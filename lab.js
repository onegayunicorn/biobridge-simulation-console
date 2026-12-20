import { SignalSimulator } from './simulation.js';
import { RecoveryController } from './recovery.js';

const byId = (id) => document.getElementById(id);
const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export class LabController {
  constructor({ t, toast, confirm }) {
    this.t = t;
    this.toast = toast;
    this.confirm = confirm;
    this.state = {
      source: 'eeg', scenario: 'stable', mode: 'automatic', threshold: 50,
      running: false, consent: false, logs: [], history: [], latest: null,
      packets: 0, runState: 'idle', lastStats: null, awaitingStart: false, recoveryRunning: false,
    };
    this.historyKey = 'biobridge.history.v1';
    this.preferencesKey = 'biobridge.preferences.v1';
    this.storageWarningShown = false;
    this.resetting = false;
    this.recovery = new RecoveryController({
      t: this.t,
      toast: this.toast,
      onLog: (level, key, values) => this.addLog(level, key, values),
      onRunningChange: (running) => this.setRecoveryRunning(running),
      onCancel: () => this.cancelRecovery(),
      onComplete: (report) => {
        if (report.passed) this.state.runState = 'stopped';
        this.updateRunStatus();
      },
    });
    this.simulator = new SignalSimulator({
      onSample: (sample) => this.handleSample(sample),
      onLog: (level, key, values) => this.handleSimulatorLog(level, key, values),
      onOutput: (state) => this.updateLed(state),
      onStop: (stats, config) => this.handleStop(stats, config),
    });
  }

  async init() {
    this.bindEvents();
    const preferences = await this.loadPersistedState();
    this.applyPreferences(preferences);
    this.syncControls();
    await this.loadHistory();
    this.updateSourceUI();
    this.updateScenarioHint();
    this.updateConsentUI();
    this.setRunningUI(false);
    this.updateRunStatus();
    this.updateMetrics();
    this.renderLog();
    this.renderHistory();
    this.resizeCanvas();
    this.recovery.init();
    if ('ResizeObserver' in window) {
      this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
      this.resizeObserver.observe(byId('signalCanvas').parentElement);
    }
  }

  bindEvents() {
    byId('startButton').addEventListener('click', () => this.start());
    byId('chartStartButton').addEventListener('click', () => this.start());
    byId('stopButton').addEventListener('click', () => this.simulator.stop('user'));
    byId('consentCheckbox').addEventListener('change', (event) => {
      this.state.consent = event.target.checked;
      this.updateConsentUI();
      this.updateRunStatus();
    });
    byId('scenarioSelect').addEventListener('change', (event) => {
      this.state.scenario = event.target.value;
      this.updateScenarioHint();
      if (this.state.running) this.simulator.setScenario(this.state.scenario);
      this.updateRunStatus();
      void this.savePreferences();
    });
    byId('modeSelect').addEventListener('change', (event) => {
      this.state.mode = event.target.value;
      if (this.state.running) this.simulator.setMode(this.state.mode);
      this.setRunningUI(this.state.running);
      this.updateRunStatus();
      void this.savePreferences();
    });
    byId('thresholdRange').addEventListener('input', (event) => {
      this.state.threshold = Number(event.target.value);
      byId('thresholdValue').textContent = String(this.state.threshold);
      byId('thresholdMarker').style.left = `${this.state.threshold}%`;
      if (this.state.running) this.simulator.setThreshold(this.state.threshold);
      this.updateSourceUI();
    });
    byId('thresholdRange').addEventListener('change', () => void this.savePreferences());
    document.querySelectorAll('[data-source]').forEach((button) => {
      button.addEventListener('click', () => this.setSource(button.dataset.source));
    });
    byId('ledToggle').addEventListener('click', () => this.simulator.setLed(!this.simulator.led, 'manual'));
    byId('pingButton').addEventListener('click', () => this.simulator.ping());
    byId('clearLogButton').addEventListener('click', () => {
      this.state.logs = [];
      this.renderLog();
    });
    byId('exportLogButton').addEventListener('click', () => this.exportLog());
    byId('clearHistoryButton').addEventListener('click', () => this.confirmClearHistory());
  }

  setSource(source) {
    if (!['eeg', 'emg'].includes(source)) return;
    this.state.source = source;
    this.state.latest = null;
    if (this.state.running) this.simulator.setSource(source);
    byId('chartEmpty').hidden = this.state.running;
    this.updateSourceUI();
    this.updateMetrics();
    this.updateRunStatus();
    this.drawChart();
    void this.savePreferences();
  }

  start() {
    if (this.state.running) return;
    if (this.recovery.active) {
      this.toast(this.t('recovery.busyError'), 'error');
      return;
    }
    if (!byId('consentCheckbox').checked) {
      this.toast(this.t('lab.consentRequired'), 'error');
      byId('consentCheckbox').focus();
      return;
    }
    if (this.state.mode === 'disabled') this.toast(this.t('lab.outputDisabledWarning'));
    this.state.consent = true;
    this.state.running = true;
    this.state.runState = 'running';
    this.state.logs = [];
    this.state.latest = null;
    this.state.packets = 0;
    this.state.lastStats = null;
    this.recovery.handleRunStart();
    this.addLog('system', 'log.runStarted', { source: this.t(`source.${this.state.source}`) });
    this.setRunningUI(true);
    this.updateMetrics();
    this.updateRunStatus();
    this.simulator.start({
      source: this.state.source, scenario: this.state.scenario,
      mode: this.state.mode, threshold: this.state.threshold,
    });
    void this.savePreferences();
  }

  handleSample(sample) {
    this.state.latest = sample;
    this.state.packets += 1;
    byId('chartEmpty').hidden = true;
    this.updateMetrics();
    this.drawChart();
  }

  handleSimulatorLog(level, key, values = {}) {
    const localized = { ...values };
    for (const field of ['scenario', 'mode', 'origin', 'state', 'source']) {
      if (localized[field]) localized[field] = this.t(`${field}.${localized[field]}`);
    }
    this.addLog(level, key, localized);
  }

  handleStop(stats, config) {
    if (this.resetting) return;
    this.state.running = false;
    this.recovery.setSimulationRunning(false);
    if (stats.reason === 'safety') this.recovery.handleSafetyStop(stats);
    else this.recovery.handleRunEnd();
    this.state.runState = stats.reason === 'safety' ? 'safety' : 'stopped';
    this.state.lastStats = stats;
    this.updateLed(false);
    this.setRunningUI(false);
    this.addLog('system', stats.reason === 'safety' ? 'log.runSafetyStopped' : 'log.runStopped');
    const record = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(), source: config.source, scenario: config.scenario,
      mode: config.mode, threshold: config.threshold, samples: stats.samples,
      duration: stats.duration, averageQuality: Math.round(stats.averageQuality),
      averageFeature: Math.round(stats.averageFeature), reason: stats.reason, stopReason: stats.reason, example: false,
    };
    this.state.history = [record, ...this.state.history].slice(0, 20);
    this.renderHistory();
    this.updateRunStatus();
    void this.saveHistory();
    this.toast(this.t(stats.reason === 'safety' ? 'lab.safetyStopped' : 'lab.runSaved'), stats.reason === 'safety' ? 'error' : 'success');
  }

  trySafety() {
    this.state.scenario = 'dropout';
    byId('scenarioSelect').value = 'dropout';
    this.updateScenarioHint();
    this.state.awaitingStart = true;
    if (this.state.running) this.simulator.setScenario('dropout');
    else {
      const ready = byId('consentCheckbox').checked;
      this.toast(this.t(ready ? 'lab.dropoutReady' : 'lab.consentRequired'), ready ? 'success' : 'error');
      if (!ready) byId('consentCheckbox').focus();
    }
    void this.savePreferences();
  }

  focusConsent() {
    this.state.awaitingStart = true;
    this.toast(this.t('lab.configureThenStart'));
    window.setTimeout(() => byId('consentCheckbox').focus({ preventScroll: true }), 0);
  }

  handleViewEnter() {
    this.resizeCanvas();
    if (this.state.awaitingStart) {
      this.state.awaitingStart = false;
      const target = this.state.scenario === 'dropout' ? byId('consentCheckbox') : byId('scenarioSelect');
      window.setTimeout(() => target.focus({ preventScroll: true }), 0);
    }
  }

  setRunningUI(running) {
    this.recovery.setSimulationRunning(running);
    byId('startButton').disabled = running;
    byId('stopButton').disabled = !running;
    byId('consentCheckbox').disabled = running;
    byId('scenarioSelect').disabled = false;
    byId('modeSelect').disabled = false;
    byId('thresholdRange').disabled = false;
    byId('chartStartButton').disabled = running;
    document.querySelectorAll('[data-source]').forEach((button) => { button.disabled = false; });
    byId('ledToggle').disabled = !running || this.state.mode !== 'manual' || (this.state.latest?.quality ?? 100) < 40;
    byId('pingButton').disabled = !running || this.state.mode === 'disabled';
    byId('navRunDot').hidden = !running;
    byId('runIndicator').className = `status-dot${running ? ' running' : ''}`;
    byId('packetPulse').classList.toggle('active', running);
    this.updateLed(running ? this.simulator.led : false);
    if (!running && !this.state.recoveryRunning) this.renderLog();
  }

  setRecoveryRunning(running) {
    if (this.resetting && !running) return;
    this.state.recoveryRunning = running;
    byId('startButton').disabled = running || this.state.running;
    byId('stopButton').disabled = !this.state.running;
    byId('scenarioSelect').disabled = running || this.state.running;
    byId('modeSelect').disabled = running || this.state.running;
    byId('thresholdRange').disabled = running || this.state.running;
    document.querySelectorAll('[data-source]').forEach((button) => { button.disabled = running || this.state.running; });
    byId('consentCheckbox').disabled = running || this.state.running;
    byId('chartStartButton').disabled = running || this.state.running;
    this.recovery.setSimulationRunning(this.state.running);
    this.updateRunStatus();
    this.renderLog();
  }

  cancelRecovery() {
    if (!this.recovery.active || this.resetting) return;
    this.recovery.cancelReview();
    this.state.runState = 'safety';
    this.addLog('system', 'log.recoveryStopped');
    this.toast(this.t('recovery.stoppedToast'));
    this.setRecoveryRunning(false);
    this.updateRunStatus();
  }

  updateLed(state) {
    byId('ledVisual').classList.toggle('on', Boolean(state));
    byId('ledState').textContent = this.t(state ? 'state.on' : 'state.off');
    byId('ledToggleText').textContent = this.t(state ? 'lab.turnOff' : 'lab.turnOn');
  }

  updateConsentUI() {
    byId('governanceConsentStatus').textContent = this.t(this.state.consent ? 'governance.consentGiven' : 'governance.consentNotGiven');
  }

  updateScenarioHint() {
    byId('scenarioHint').textContent = this.t(`scenarioHint.${this.state.scenario}`);
  }

  updateSourceUI() {
    const eeg = this.state.source === 'eeg';
    byId('channelKicker').textContent = this.t(eeg ? 'lab.eegKicker' : 'lab.emgKicker');
    byId('channelTitle').textContent = this.t(eeg ? 'lab.eegChannel' : 'lab.emgChannel');
    byId('channelUnit').textContent = this.t(eeg ? 'lab.microvolts' : 'lab.arbitraryUnit');
    byId('chartLegend').textContent = this.t(eeg ? 'lab.eegLegend' : 'lab.emgLegend');
    byId('featureLabel').textContent = this.t(eeg ? 'lab.alphaPower' : 'lab.emgIntensity');
    byId('featureHint').textContent = this.t(eeg ? 'lab.alphaHint' : 'lab.emgHint', { threshold: this.state.threshold });
    document.querySelectorAll('[data-source]').forEach((button) => {
      const active = button.dataset.source === this.state.source;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  updateMetrics() {
    const sample = this.state.latest;
    const quality = sample ? sample.quality : 0;
    const feature = sample ? sample.feature : 0;
    byId('channelValue').textContent = sample ? sample.samples[sample.samples.length - 1].toFixed(2) : '—';
    byId('qualityValue').textContent = sample ? `${Math.round(quality)}%` : '—';
    byId('featureValue').textContent = sample ? String(Math.round(feature)) : '—';
    byId('packetValue').textContent = String(this.state.packets);
    byId('qualityMeter').style.width = `${quality}%`;
    byId('featureMeter').style.width = `${feature}%`;
    byId('thresholdMarker').style.left = `${this.state.threshold}%`;
    const qualityKey = !sample ? 'idle' : quality >= 75 ? 'good' : quality >= 40 ? 'warning' : 'poor';
    byId('qualityState').textContent = this.t(`quality.${qualityKey}`);
    byId('qualityState').className = `tag ${qualityKey === 'good' ? 'good' : qualityKey === 'warning' ? 'warning' : qualityKey === 'poor' ? 'danger' : 'neutral'}`;
    byId('qualityMeter').className = qualityKey === 'warning' ? 'warning' : qualityKey === 'poor' ? 'danger' : '';
    byId('ledToggle').disabled = !this.state.running || this.state.mode !== 'manual' || qualityKey === 'poor';
  }

  updateRunStatus() {
    let status = this.state.runState;
    if (this.state.recoveryRunning) status = 'recovery';
    if (status === 'idle' && this.state.consent) status = 'ready';
    byId('runStatusText').textContent = this.t(`run.${status}`);
    const detailKey = status === 'running' ? 'run.runningDetail' : status === 'ready' ? 'run.readyDetail' : status === 'recovery' ? 'run.recoveryDetail' : status === 'safety' ? 'run.safetyDetail' : status === 'stopped' ? 'run.stoppedDetail' : 'run.idleDetail';
    const values = status === 'running' ? { source: this.t(`source.${this.state.source}`), scenario: this.t(`scenario.${this.state.scenario}`) } : {};
    byId('runStatusDetail').textContent = this.t(detailKey, values);
    byId('runStatusDot').className = `status-dot${status === 'running' || status === 'recovery' ? ' running' : status === 'safety' ? ' danger' : status === 'ready' ? ' running' : ''}`;
  }

  addLog(level, key, values = {}) {
    this.state.logs.push({ id: Date.now() + Math.random(), time: new Date(), level, message: this.t(key, values) });
    this.state.logs = this.state.logs.slice(-80);
    this.renderLog();
  }

  renderLog() {
    const log = byId('eventLog');
    log.replaceChildren();
    const empty = this.state.logs.length === 0;
    log.hidden = empty;
    byId('logEmpty').hidden = !empty;
    const locked = this.state.recoveryRunning;
    byId('exportLogButton').disabled = empty || locked;
    byId('clearLogButton').disabled = empty || locked;
    for (const entry of this.state.logs) {
      const row = make('div', `log-entry ${entry.level}`);
      row.append(make('span', 'log-time', entry.time.toLocaleTimeString([], { hour12: false })));
      row.append(make('span', 'log-level', this.t(`logLevel.${entry.level}`)));
      row.append(make('span', 'log-message', entry.message));
      log.append(row);
    }
    log.scrollTop = log.scrollHeight;
  }

  renderHistory() {
    const container = byId('runHistory');
    container.replaceChildren();
    const empty = this.state.history.length === 0;
    container.hidden = empty;
    byId('historyEmpty').hidden = !empty;
    byId('clearHistoryButton').disabled = empty;
    for (const run of this.state.history) {
      const item = make('article', 'history-item');
      item.append(make('strong', '', `${this.t(`source.${run.source}`)} · ${this.t(`scenario.${run.scenario}`)}${run.example ? ` · ${this.t('history.example')}` : ''}`));
      item.append(make('small', '', new Date(run.timestamp).toLocaleString()));
      item.append(make('span', `tag ${run.stopReason === 'safety' ? 'danger' : 'neutral'}`, this.t(run.stopReason === 'safety' ? 'history.safetyStop' : 'history.userStop')));
      const meta = make('div', 'history-meta');
      meta.append(make('span', '', this.t('history.windows', { count: run.samples })));
      meta.append(make('span', '', this.t('history.quality', { value: run.averageQuality })));
      item.append(meta);
      container.append(item);
    }
  }

  resizeCanvas() {
    const canvas = byId('signalCanvas');
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    this.context = canvas.getContext('2d');
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.drawChart();
  }

  drawChart() {
    const canvas = byId('signalCanvas');
    const context = this.context || canvas.getContext('2d');
    if (!context) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const styles = getComputedStyle(document.documentElement);
    context.clearRect(0, 0, width, height);
    context.lineWidth = 1;
    context.strokeStyle = styles.getPropertyValue('--border');
    for (let index = 0; index <= 10; index += 1) {
      const x = (index / 10) * width;
      context.beginPath(); context.moveTo(x, 0); context.lineTo(x, height); context.stroke();
    }
    for (let index = 0; index <= 4; index += 1) {
      const y = (index / 4) * height;
      context.beginPath(); context.moveTo(0, y); context.lineTo(width, y); context.stroke();
    }
    const samples = this.state.latest?.samples;
    if (!samples?.length) return;
    context.strokeStyle = styles.getPropertyValue('--primary');
    context.lineWidth = 1.8;
    context.beginPath();
    samples.forEach((sample, index) => {
      const x = (index / (samples.length - 1)) * width;
      const y = height / 2 - Math.max(-1.2, Math.min(1.2, sample)) * height * 0.36;
      if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
    });
    context.stroke();
  }

  async loadHistory() {
    const storedHistory = await this.readStorage(this.historyKey);
    if (storedHistory.success) {
      if (storedHistory.value === null) {
        this.state.history = this.createSeedHistory();
        await this.saveHistory();
      } else {
        try {
          const parsed = JSON.parse(storedHistory.value);
          if (!Array.isArray(parsed)) throw new Error('Invalid history');
          this.state.history = parsed
            .filter((run) => run && typeof run === 'object' && !Number.isNaN(Date.parse(run.timestamp)))
            .slice(0, 20)
            .map((run, index) => this.normalizeRun(run, index));
        } catch {
          this.state.history = [];
          this.toast(this.t('storage.invalidHistory'), 'error');
        }
      }
    }

  }

  async loadPersistedState() {
    const storedPreferences = await this.readStorage(this.preferencesKey);
    const preferences = {};
    if (storedPreferences.success && storedPreferences.value !== null) {
      try {
        const parsed = JSON.parse(storedPreferences.value);
        if (!parsed || typeof parsed !== 'object') throw new Error('Invalid preferences');
        Object.assign(preferences, parsed);
      } catch {
        this.toast(this.t('storage.invalidPreferences'), 'error');
      }
    }
    return preferences;
  }

  applyPreferences(preferences) {
    if (['eeg', 'emg'].includes(preferences.source)) this.state.source = preferences.source;
    if (['stable', 'noisy', 'dropout'].includes(preferences.scenario)) this.state.scenario = preferences.scenario;
    if (['automatic', 'manual', 'disabled'].includes(preferences.mode)) this.state.mode = preferences.mode;
    if (Number.isFinite(preferences.threshold)) {
      this.state.threshold = Math.min(90, Math.max(10, Math.round(preferences.threshold)));
    }
  }

  normalizeRun(run, index) {
    return {
      id: String(run.id || `restored-${index}`),
      timestamp: run.timestamp,
      source: ['eeg', 'emg'].includes(run.source) ? run.source : 'eeg',
      scenario: ['stable', 'noisy', 'dropout'].includes(run.scenario) ? run.scenario : 'stable',
      mode: ['automatic', 'manual', 'disabled'].includes(run.mode) ? run.mode : 'disabled',
      threshold: Number.isFinite(run.threshold) ? Math.min(90, Math.max(10, run.threshold)) : 50,
      samples: Math.max(0, Number(run.samples) || 0),
      duration: Math.max(0, Number(run.duration) || 0),
      averageQuality: Math.max(0, Number(run.averageQuality) || 0),
      averageFeature: Math.max(0, Number(run.averageFeature) || 0),
      reason: ['user', 'safety'].includes(run.stopReason || run.reason) ? (run.stopReason || run.reason) : 'user',
      stopReason: ['user', 'safety'].includes(run.stopReason || run.reason) ? (run.stopReason || run.reason) : 'user',
      example: Boolean(run.example),
    };
  }

  createSeedHistory() {
    const now = Date.now();
    return [
      {
        id: 'example-eeg', timestamp: new Date(now - 86400000).toISOString(), source: 'eeg',
        scenario: 'stable', mode: 'automatic', threshold: 50, samples: 125, duration: 30,
        averageQuality: 93, averageFeature: 54, reason: 'user', stopReason: 'user', example: true,
      },
      {
        id: 'example-emg', timestamp: new Date(now - 172800000).toISOString(), source: 'emg',
        scenario: 'noisy', mode: 'manual', threshold: 60, samples: 42, duration: 10.08,
        averageQuality: 61, averageFeature: 38, reason: 'user', stopReason: 'user', example: true,
      },
    ];
  }

  syncControls() {
    byId('scenarioSelect').value = this.state.scenario;
    byId('modeSelect').value = this.state.mode;
    byId('thresholdRange').value = String(this.state.threshold);
    byId('thresholdValue').textContent = String(this.state.threshold);
    byId('thresholdMarker').style.left = `${this.state.threshold}%`;
  }

  async savePreferences() {
    const preferences = {
      source: this.state.source, scenario: this.state.scenario,
      mode: this.state.mode, threshold: this.state.threshold,
    };
    await this.writeStorage(this.preferencesKey, JSON.stringify(preferences));
  }

  async saveHistory() {
    await this.writeStorage(this.historyKey, JSON.stringify(this.state.history));
  }

  async readStorage(key) {
    try {
      const storage = window.miniappsAI?.storage;
      if (!storage) throw new Error('Storage unavailable');
      const value = await storage.getItem(key);
      return { success: true, value: value ?? null };
    } catch {
      this.showStorageWarning();
      return { success: false, value: null };
    }
  }

  async writeStorage(key, value) {
    try {
      const storage = window.miniappsAI?.storage;
      if (!storage) throw new Error('Storage unavailable');
      await storage.setItem(key, value);
      return true;
    } catch {
      this.showStorageWarning();
      return false;
    }
  }

  async removeStoredValue(key) {
    try {
      const storage = window.miniappsAI?.storage;
      if (!storage) throw new Error('Storage unavailable');
      await storage.removeItem(key);
      return true;
    } catch {
      this.showStorageWarning();
      return false;
    }
  }

  showStorageWarning() {
    if (this.storageWarningShown) return;
    this.storageWarningShown = true;
    this.toast(this.t('storage.unavailable'), 'error');
  }

  exportLog() {
    if (!this.state.logs.length) {
      this.toast(this.t('lab.logExportEmpty'), 'error');
      return;
    }
    try {
      const payload = {
        schema: 'biobridge.session-log.v1',
        disclaimer: this.t('export.disclaimer'),
        exportedAt: new Date().toISOString(),
        events: this.state.logs.map((entry) => ({
          timestamp: entry.time.toISOString(), level: entry.level, message: entry.message,
        })),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `biobridge-log-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.toast(this.t('lab.logExported'));
    } catch {
      this.toast(this.t('lab.logExportError'), 'error');
    }
  }

  async confirmClearHistory() {
    const accepted = await this.confirm({
      title: this.t('confirm.clearHistoryTitle'), message: this.t('confirm.clearHistoryMessage'),
      confirmLabel: this.t('confirm.clearHistoryAction'),
    });
    if (!accepted) return;
    this.state.history = [];
    this.renderHistory();
    await this.saveHistory();
    this.toast(this.t('lab.historyCleared'));
  }

  async deleteAllData() {
    const accepted = await this.confirm({
      title: this.t('confirm.deleteDataTitle'), message: this.t('confirm.deleteDataMessage'),
      confirmLabel: this.t('confirm.deleteDataAction'),
    });
    if (!accepted) return null;
    this.resetting = true;
    this.recovery.reset();
    if (this.state.running) this.simulator.stop('user');
    this.simulator.dispose();
    Object.assign(this.state, {
      source: 'eeg', scenario: 'stable', mode: 'automatic', threshold: 50,
      running: false, consent: false, logs: [], history: [], latest: null,
      packets: 0, runState: 'idle', lastStats: null, awaitingStart: false,
      recoveryRunning: false,
    });
    byId('consentCheckbox').checked = false;
    this.syncControls();
    const historyRemoved = await this.removeStoredValue(this.historyKey);
    const preferencesRemoved = await this.removeStoredValue(this.preferencesKey);
    const storageCleared = historyRemoved && preferencesRemoved;
    this.setRunningUI(false);
    this.updateSourceUI();
    this.updateScenarioHint();
    this.updateConsentUI();
    this.updateMetrics();
    this.updateRunStatus();
    this.renderLog();
    this.renderHistory();
    byId('chartEmpty').hidden = false;
    this.drawChart();
    this.resetting = false;
    return storageCleared;
  }
}
