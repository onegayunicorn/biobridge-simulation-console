import { kernelDrivers } from './kernel_drivers.js';

const byId = (id) => document.getElementById(id);
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const WINDOW_SIZE = 10;
const TICK_MS = 90;
const MAX_LOGS = 180;
// Automatic output stability filter: the raw window feature crosses a single
// threshold every few seconds, so require hysteresis, confirmation windows,
// and a minimum dwell time before the virtual LED changes state.
const OUTPUT_HYSTERESIS = 8;
const OUTPUT_CONFIRM_WINDOWS = 2;
const OUTPUT_MIN_DWELL_WINDOWS = 6;

export class KernelController {
  constructor({ t, toast, downloadTextFile }) {
    this.t = t;
    this.toast = toast;
    this.downloadTextFile = downloadTextFile;
    this.drivers = kernelDrivers;
    this.probes = new Map();
    this.state = {
      driverId: 'virtual',
      consent: false,
      running: false,
      latched: false,
      featureThreshold: 50,
      qualityGate: 40,
      samples: 0,
      windows: 0,
      quality: null,
      feature: null,
      output: 0,
      lastWindow: null,
      poorWindows: 0,
      logs: [],
    };
    this.buffer = [];
    this.timer = null;
    this.read = null;
    this.closeHandlers = [];
    this.starting = false;
    this.pendingOutput = null;
    this.pendingOutputCount = 0;
    this.lastOutputSwitchWindow = -Infinity;
    this.outputHeld = false;
    this.onWindow = null;
  }

  async init() {
    this.bindEvents();
    this.syncControls();
    this.renderDrivers();
    this.updateStage('acquire', 'idle');
    this.updateStage('window', 'idle');
    this.updateStage('feature', 'idle');
    this.updateStage('gate', 'idle');
    this.updateStage('output', 'idle');
    this.updateMetrics();
    this.updateStatus();
    this.renderLog();
    byId('kernelHardwareFlag').textContent = this.t('kernel.false');
    byId('kernelCommandFlag').textContent = this.t('kernel.false');
    byId('kernelReleaseFlag').textContent = this.t('kernel.false');
    await this.probeAll();
  }

  bindEvents() {
    byId('kernelDriverGrid').addEventListener('click', (event) => {
      const card = event.target.closest('[data-kernel-driver]');
      if (!card || this.state.running || this.state.latched) return;
      this.selectDriver(card.dataset.kernelDriver);
    });
    byId('kernelConsent').addEventListener('change', (event) => {
      this.state.consent = event.target.checked;
      this.syncControls();
    });
    byId('kernelStart').addEventListener('click', () => { void this.start(); });
    byId('kernelStop').addEventListener('click', () => this.stop('user'));
    byId('kernelResetLatch').addEventListener('click', () => this.resetLatch());
    byId('kernelExport').addEventListener('click', () => this.exportReport());
    byId('kernelClearLog').addEventListener('click', () => {
      if (this.state.running) return;
      this.state.logs = [];
      this.renderLog();
    });
    byId('kernelFeatureThreshold').addEventListener('input', (event) => {
      this.state.featureThreshold = Number(event.target.value);
      byId('kernelFeatureThresholdValue').textContent = String(this.state.featureThreshold);
    });
    byId('kernelQualityGate').addEventListener('input', (event) => {
      this.state.qualityGate = Number(event.target.value);
      byId('kernelQualityGateValue').textContent = String(this.state.qualityGate);
    });
  }

  async probeAll() {
    for (const driver of this.drivers) {
      try {
        const result = await driver.probe();
        this.probes.set(driver.id, result);
      } catch {
        this.probes.set(driver.id, { status: 'unsupported', detailKey: 'kernel.probe.failed' });
      }
    }
    this.renderDrivers();
    this.updateStatus();
  }

  selectDriver(driverId) {
    if (!this.drivers.some((driver) => driver.id === driverId)) return;
    this.state.driverId = driverId;
    this.renderDrivers();
    this.updateStatus();
  }

  currentDriver() {
    return this.drivers.find((driver) => driver.id === this.state.driverId) || this.drivers[0];
  }

  renderDrivers() {
    const grid = byId('kernelDriverGrid');
    grid.replaceChildren();
    this.drivers.forEach((driver) => {
      const probe = this.probes.get(driver.id) || { status: 'checking', detailKey: 'kernel.probe.checking' };
      const selected = driver.id === this.state.driverId;
      const button = element('button', `kernel-driver${selected ? ' selected' : ''}`);
      button.type = 'button';
      button.dataset.kernelDriver = driver.id;
      button.setAttribute('aria-pressed', String(selected));
      button.disabled = this.state.running || this.state.latched;
      const top = element('div', 'kernel-driver-top');
      const statusClass = probe.status === 'ready' ? 'success' : probe.status === 'checking' ? 'neutral' : 'warning';
      top.append(
        element('strong', '', this.t(driver.labelKey)),
        element('span', `tag ${statusClass}`, this.t(`kernel.status.${probe.status}`)),
      );
      button.append(top, element('p', '', this.t(driver.summaryKey)));
      const detail = element('small', '', this.t(probe.detailKey));
      button.append(detail);
      grid.append(button);
    });
    const driver = this.currentDriver();
    const probe = this.probes.get(driver.id);
    byId('kernelDriverName').textContent = this.t(driver.labelKey);
    byId('kernelDriverProbe').textContent = probe ? this.t(probe.detailKey) : this.t('kernel.probe.checking');
    this.syncControls();
  }

  addLog(level, key, values) {
    this.state.logs.unshift({
      time: new Date(),
      level,
      message: this.t(key, values),
    });
    if (this.state.logs.length > MAX_LOGS) this.state.logs.length = MAX_LOGS;
    this.renderLog();
  }

  renderLog() {
    const log = byId('kernelLog');
    log.replaceChildren();
    for (const entry of this.state.logs) {
      const row = element('div', `log-entry ${entry.level}`);
      row.append(
        element('span', 'log-time', entry.time.toLocaleTimeString([], { hour12: false })),
        element('span', 'log-level', this.t(`logLevel.${entry.level}`)),
        element('span', 'log-message', entry.message),
      );
      log.append(row);
    }
    byId('kernelLogEmpty').hidden = this.state.logs.length > 0;
    byId('kernelClearLog').disabled = this.state.running || this.state.logs.length === 0;
  }

  updateStage(stage, status) {
    const node = document.querySelector(`[data-kernel-stage="${stage}"]`);
    if (!node) return;
    node.dataset.state = status;
    const label = node.querySelector('.kernel-stage-state');
    if (label) label.textContent = this.t(`kernel.stageState.${status}`);
  }

  updateMetrics() {
    const state = this.state;
    byId('kernelMetricSamples').textContent = String(state.samples);
    byId('kernelMetricWindows').textContent = String(state.windows);
    byId('kernelMetricQuality').textContent = state.quality === null ? '—' : `${state.quality}%`;
    byId('kernelMetricFeature').textContent = state.feature === null ? '—' : String(state.feature);
    byId('kernelMetricOutput').textContent = this.t(state.output ? 'state.on' : 'state.off');
  }

  updateStatus() {
    const state = this.state;
    const tag = byId('kernelStatus');
    if (state.latched) {
      tag.className = 'tag danger';
      tag.textContent = this.t('kernel.status.latched');
    } else if (state.running) {
      tag.className = 'tag success';
      tag.textContent = this.t('kernel.status.running');
    } else {
      tag.className = 'tag neutral';
      tag.textContent = this.t('kernel.status.idle');
    }
    byId('kernelLatchNote').hidden = !state.latched;
  }

  syncControls() {
    const state = this.state;
    const probe = this.probes.get(state.driverId);
    const ready = !probe || probe.status === 'ready';
    const locked = state.running || state.latched || this.starting;
    byId('kernelStart').disabled = locked || !state.consent || !ready;
    byId('kernelStop').disabled = !state.running;
    byId('kernelResetLatch').disabled = !state.latched || state.running;
    byId('kernelConsent').disabled = locked;
    byId('kernelFeatureThreshold').disabled = state.running;
    byId('kernelQualityGate').disabled = state.running;
    byId('kernelExport').disabled = state.samples === 0 && state.logs.length === 0;
    byId('kernelClearLog').disabled = state.running || state.logs.length === 0;
    byId('kernelStartHint').textContent = this.t(
      !state.consent ? 'kernel.hint.consent' : !ready ? 'kernel.hint.unsupported' : 'kernel.hint.ready',
    );
    document.querySelectorAll('[data-kernel-driver]').forEach((card) => {
      card.disabled = locked;
      const selected = card.dataset.kernelDriver === state.driverId;
      card.classList.toggle('selected', selected);
      card.setAttribute('aria-pressed', String(selected));
    });
  }

  async start() {
    if (this.state.running || this.starting) return;
    if (!this.state.consent) {
      this.toast(this.t('kernel.hint.consent'), 'error');
      return;
    }
    const driver = this.currentDriver();
    const probe = this.probes.get(driver.id);
    if (probe && probe.status !== 'ready') {
      this.toast(this.t('kernel.hint.unsupported'), 'error');
      return;
    }
    this.starting = true;
    this.syncControls();
    let read;
    try {
      const context = { onClose: (fn) => { this.closeHandlers.push(fn); } };
      read = await driver.open(context);
      if (typeof read !== 'function') throw new Error('Driver returned no reader');
    } catch (error) {
      this.closeHandlers.splice(0).forEach((fn) => { try { fn(); } catch { /* ignore */ } });
      this.starting = false;
      this.syncControls();
      this.addLog('safety', 'kernel.log.openFailed', { driver: this.t(driver.labelKey) });
      this.toast(this.t('kernel.toast.openFailed'), 'error');
      console.warn('BioBridge kernel driver open failed', error);
      return;
    }
    this.starting = false;
    this.read = read;
    this.buffer = [];
    Object.assign(this.state, {
      running: true, latched: false, samples: 0, windows: 0,
      quality: null, feature: null, output: 0, lastWindow: null, poorWindows: 0,
    });
    this.pendingOutput = null;
    this.pendingOutputCount = 0;
    this.lastOutputSwitchWindow = -Infinity;
    this.outputHeld = false;
    this.updateStage('acquire', 'active');
    this.updateStage('window', 'active');
    this.updateStage('feature', 'idle');
    this.updateStage('gate', 'idle');
    this.updateStage('output', 'idle');
    this.updateMetrics();
    this.updateStatus();
    this.syncControls();
    this.addLog('system', 'kernel.log.started', { driver: this.t(driver.labelKey) });
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  tick() {
    if (!this.state.running || !this.read) return;
    let value = null;
    try {
      value = this.read();
    } catch {
      value = null;
    }
    const valid = typeof value === 'number' && Number.isFinite(value);
    this.buffer.push(valid ? Math.max(0, Math.min(1, value)) : null);
    this.state.samples += 1;
    if (this.buffer.length < WINDOW_SIZE) {
      this.updateStage('window', 'active');
      this.updateMetrics();
      return;
    }
    const window = this.buffer;
    this.buffer = [];
    this.evaluateWindow(window);
  }

  evaluateWindow(window) {
    const state = this.state;
    const valid = window.filter((value) => value !== null);
    const quality = Math.round((valid.length / window.length) * 100);
    const feature = valid.length ? Math.round((valid.reduce((sum, value) => sum + value, 0) / valid.length) * 100) : 0;
    state.windows += 1;
    state.quality = quality;
    state.feature = feature;
    this.updateStage('feature', 'done');

    const qualityOk = quality >= state.qualityGate;
    if (!qualityOk) {
      state.poorWindows += 1;
      this.addLog('warning', 'kernel.log.poorWindow', { quality, gate: state.qualityGate, count: state.poorWindows });
    } else {
      state.poorWindows = 0;
    }
    this.updateStage('gate', qualityOk ? 'done' : 'fault');

    if (state.poorWindows >= 3) {
      state.output = 0;
      this.updateMetrics();
      this.safetyStop();
      return;
    }

    const next = this.stableOutput(feature, qualityOk);
    if (next !== state.output) {
      state.output = next;
      this.addLog('device', next ? 'kernel.log.outputOn' : 'kernel.log.outputOff', { feature, threshold: state.featureThreshold });
    }
    this.updateStage('output', next ? 'active' : 'idle');
    this.updateMetrics();
    // Read-only snapshot of the last evaluated window for the repository bridge.
    // It is never written back into the pipeline or its safety latch.
    state.lastWindow = { feature, quality, qualityOk, output: state.output, windows: state.windows, latched: state.latched };
    if (typeof this.onWindow === 'function') {
      try {
        this.onWindow(state.lastWindow);
      } catch {
        // A listener must never affect the kernel pipeline or its safety latch.
      }
    }
  }

  stableOutput(feature, qualityOk) {
    const state = this.state;
    if (!qualityOk) {
      this.pendingOutput = null;
      this.pendingOutputCount = 0;
      this.outputHeld = false;
      return 0;
    }
    const onBoundary = state.featureThreshold + OUTPUT_HYSTERESIS;
    const offBoundary = state.featureThreshold - OUTPUT_HYSTERESIS;
    let wanted = null;
    if (!state.output && feature >= onBoundary) wanted = 1;
    else if (state.output && feature <= offBoundary) wanted = 0;
    if (wanted === null) {
      this.pendingOutput = null;
      this.pendingOutputCount = 0;
      this.outputHeld = false;
      return state.output;
    }
    if (wanted === this.pendingOutput) this.pendingOutputCount += 1;
    else {
      this.pendingOutput = wanted;
      this.pendingOutputCount = 1;
    }
    const confirmed = this.pendingOutputCount >= OUTPUT_CONFIRM_WINDOWS;
    const dwellElapsed = state.windows - this.lastOutputSwitchWindow >= OUTPUT_MIN_DWELL_WINDOWS;
    if (!confirmed || !dwellElapsed) {
      if (!this.outputHeld) {
        this.outputHeld = true;
        this.addLog('system', 'kernel.log.outputHeld', { feature, threshold: state.featureThreshold });
      }
      return state.output;
    }
    this.pendingOutput = null;
    this.pendingOutputCount = 0;
    this.outputHeld = false;
    this.lastOutputSwitchWindow = state.windows;
    return wanted;
  }

  teardown() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.closeHandlers.splice(0).forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    this.read = null;
    this.buffer = [];
    this.pendingOutput = null;
    this.pendingOutputCount = 0;
    this.outputHeld = false;
  }

  safetyStop() {
    this.teardown();
    this.state.running = false;
    this.state.latched = true;
    this.state.output = 0;
    this.state.poorWindows = 0;
    this.updateStage('acquire', 'fault');
    this.updateStage('window', 'fault');
    this.updateStage('output', 'fault');
    this.updateMetrics();
    this.updateStatus();
    this.syncControls();
    this.addLog('safety', 'kernel.log.safetyStop', { gate: this.state.qualityGate });
    this.toast(this.t('kernel.toast.safetyStop'), 'error');
  }

  stop(reason) {
    if (!this.state.running) return;
    this.teardown();
    this.state.running = false;
    this.state.output = 0;
    this.state.poorWindows = 0;
    this.updateStage('acquire', 'idle');
    this.updateStage('window', 'idle');
    this.updateStage('output', 'idle');
    this.updateMetrics();
    this.updateStatus();
    this.syncControls();
    this.addLog('system', reason === 'user' ? 'kernel.log.userStop' : 'kernel.log.stopped');
    if (reason === 'user') this.toast(this.t('kernel.toast.stopped'));
  }

  resetLatch() {
    if (!this.state.latched) return;
    this.state.latched = false;
    this.state.output = 0;
    this.state.quality = null;
    this.state.feature = null;
    this.pendingOutput = null;
    this.pendingOutputCount = 0;
    this.lastOutputSwitchWindow = -Infinity;
    this.outputHeld = false;
    this.updateStage('acquire', 'idle');
    this.updateStage('window', 'idle');
    this.updateStage('feature', 'idle');
    this.updateStage('gate', 'idle');
    this.updateStage('output', 'idle');
    this.updateMetrics();
    this.updateStatus();
    this.syncControls();
    this.addLog('system', 'kernel.log.latchCleared');
  }

  exportReport() {
    try {
      const state = this.state;
      const driver = this.currentDriver();
      const probe = this.probes.get(driver.id) || null;
      const payload = {
        schema: 'biobridge.kernel-pipeline-report.v1',
        exported_at: new Date().toISOString(),
        driver: driver.id,
        driver_kind: driver.kind,
        driver_probe: probe ? probe.status : 'unknown',
        window_size: WINDOW_SIZE,
        sample_interval_ms: TICK_MS,
        config: { feature_threshold: state.featureThreshold, quality_gate: state.qualityGate },
        result: {
          samples: state.samples,
          windows: state.windows,
          last_quality: state.quality,
          last_feature: state.feature,
          virtual_output: state.output ? '0x01' : '0x00',
          safety_stop_latched: state.latched,
        },
        authorization: { hardware_authorized: false, command_authorized: false, release_authorized: false },
        data_class: driver.kind === 'virtual' ? 'SYNTHETIC_WEBAPP_SIGNAL' : 'DEVICE_SENSOR_TELEMETRY',
        not_a_biosignal: true,
        logs: state.logs.map((entry) => ({ time: entry.time.toISOString(), level: entry.level, message: entry.message })),
        note: this.t('kernel.exportNote'),
      };
      const name = `biobridge-kernel-pipeline-${new Date().toISOString().slice(0, 10)}.json`;
      this.downloadTextFile(name, JSON.stringify(payload, null, 2));
    } catch {
      this.toast(this.t('kernel.toast.exportError'), 'error');
    }
  }
}
