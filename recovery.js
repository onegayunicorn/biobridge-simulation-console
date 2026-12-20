const QUALITY_FLOOR = 40;
const REQUIRED_CLEAN_WINDOWS = 3;
const FEATURE_THRESHOLD = 50;
const WINDOW_DELAY_MS = 420;
const SIMULATION_LABEL = 'SIMULATED DATA — NOT A PHYSICAL MEASUREMENT';
const SCRIPT = [
  { quality: 92, feature: 42 },
  { quality: 88, feature: 38 },
  { quality: 24, feature: 12 },
  { quality: 91, feature: 44 },
  { quality: 90, feature: 41 },
  { quality: 93, feature: 46 },
];

const byId = (id) => document.getElementById(id);
const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export function buildRecoveryReport() {
  let consecutiveClean = 0;
  let latchCleared = false;
  const windows = SCRIPT.map((entry, index) => {
    const clean = entry.quality >= QUALITY_FLOOR;
    consecutiveClean = clean ? consecutiveClean + 1 : 0;
    const lockoutCleared = !latchCleared && consecutiveClean >= REQUIRED_CLEAN_WINDOWS;
    if (lockoutCleared) latchCleared = true;
    return {
      window: index + 1,
      quality: entry.quality,
      feature: entry.feature,
      clean,
      consecutiveClean,
      lockoutCleared,
      featureSuppressed: entry.feature < FEATURE_THRESHOLD,
      featurePublished: false,
      virtualOutput: 0,
      commandAuthorized: false,
      hardwareAuthorized: false,
      releaseAuthorized: false,
    };
  });
  const finalWindow = windows[windows.length - 1];
  const passed = windows.length === SCRIPT.length
    && windows[2].consecutiveClean === 0
    && finalWindow.consecutiveClean === REQUIRED_CLEAN_WINDOWS
    && finalWindow.lockoutCleared
    && windows.slice(0, -1).every((entry) => !entry.lockoutCleared)
    && windows.every((entry) => entry.featureSuppressed && entry.virtualOutput === 0 && !entry.featurePublished
      && !entry.commandAuthorized && !entry.hardwareAuthorized && !entry.releaseAuthorized);
  return {
    schema: 'biobridge.recovery-window.v1',
    simulationLabel: SIMULATION_LABEL,
    source: 'scripted-synthetic-quality-v1',
    qualityFloor: QUALITY_FLOOR,
    featureThreshold: FEATURE_THRESHOLD,
    requiredCleanWindows: REQUIRED_CLEAN_WINDOWS,
    commandAuthorized: false,
    hardwareAuthorized: false,
    releaseAuthorized: false,
    physicalTestingPerformed: false,
    automaticRestart: false,
    virtualOutput: 0,
    latchCleared,
    passed,
    windows,
  };
}

export class RecoveryController {
  constructor({ t, toast, onLog, onRunningChange, onComplete, onCancel }) {
    this.t = t;
    this.toast = toast;
    this.onLog = onLog;
    this.onRunningChange = onRunningChange || (() => {});
    this.onComplete = onComplete || (() => {});
    this.onCancel = onCancel || (() => {});
    this.active = false;
    this.complete = false;
    this.safetyLatched = false;
    this.simulationRunning = false;
    this.consecutiveClean = 0;
    this.results = [];
    this.report = null;
    this.trigger = null;
    this.timer = null;
    this.generation = 0;
  }

  init() {
    byId('recoveryRun').addEventListener('click', () => this.start());
    byId('recoveryCancel').addEventListener('click', () => this.onCancel?.());
    byId('recoveryExport').addEventListener('click', () => this.exportReport());
    this.renderIdle();
    this.updateProgress();
  }

  setSimulationRunning(running) {
    this.simulationRunning = running;
    this.updateRunButton();
  }

  handleRunStart() {
    this.reset();
  }

  handleRunEnd() {
    this.reset();
  }

  handleSafetyStop(stats) {
    this.cancel();
    this.safetyLatched = true;
    this.trigger = {
      reason: 'safety',
      windows: stats.samples,
      averageQuality: Math.round(stats.averageQuality),
      averageFeature: Math.round(stats.averageFeature),
    };
    this.clearResults();
    this.renderReady();
  }

  clearResults() {
    this.complete = false;
    this.report = null;
    this.consecutiveClean = 0;
    this.results = [];
    this.renderResults();
    this.updateProgress();
  }

  reset() {
    this.cancel(false);
    this.safetyLatched = false;
    this.trigger = null;
    this.clearResults();
    this.renderIdle();
  }

  cancel(notify = true) {
    this.generation += 1;
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = null;
    const wasActive = this.active;
    this.active = false;
    if (wasActive && notify) this.onRunningChange(false);
  }

  cancelReview(notify = true) {
    if (!this.active) return;
    this.cancel(notify);
    this.clearResults();
    this.renderReady();
  }

  start() {
    if (this.active || this.simulationRunning || !this.safetyLatched) return;
    const report = buildRecoveryReport();
    this.active = true;
    this.complete = false;
    this.report = null;
    this.results = [];
    this.consecutiveClean = 0;
    this.startedAt = new Date().toISOString();
    const generation = ++this.generation;
    this.onLog('system', 'log.recoveryStarted');
    this.onRunningChange(true);
    this.renderResults();
    this.updateProgress();
    this.renderRunning();
    const step = (index) => {
      if (!this.active || generation !== this.generation) return;
      const entry = report.windows[index];
      this.results.push(entry);
      this.consecutiveClean = entry.consecutiveClean;
      this.renderResults();
      this.updateProgress();
      if (!entry.clean) this.onLog('warning', 'log.recoveryReset', { window: entry.window, quality: entry.quality });
      else if (entry.lockoutCleared) this.onLog('system', 'log.recoveryCleared', { window: entry.window });
      else this.onLog('data', 'log.recoveryClean', { window: entry.window, count: entry.consecutiveClean, quality: entry.quality });
      if (entry.lockoutCleared || index === report.windows.length - 1) {
        this.finish(report, generation);
        return;
      }
      byId('recoveryStatusTitle').textContent = this.t('recovery.checkingTitle');
      byId('recoveryStatusDetail').textContent = this.t(entry.clean ? 'recovery.cleanDetail' : 'recovery.poorDetail', {
        window: entry.window, count: entry.consecutiveClean, quality: entry.quality,
      });
      this.timer = window.setTimeout(() => step(index + 1), WINDOW_DELAY_MS);
    };
    this.timer = window.setTimeout(() => step(0), 220);
  }

  finish(report, generation) {
    if (!this.active || generation !== this.generation) return;
    this.active = false;
    this.complete = true;
    this.timer = null;
    const finalWindow = this.results[this.results.length - 1];
    const passed = report.passed && this.results.length === report.windows.length
      && finalWindow?.consecutiveClean === REQUIRED_CLEAN_WINDOWS
      && finalWindow?.lockoutCleared === true
      && this.results.every((entry) => entry.featureSuppressed && entry.virtualOutput === 0 && !entry.featurePublished
        && !entry.commandAuthorized && !entry.hardwareAuthorized && !entry.releaseAuthorized);
    this.report = {
      ...report,
      passed,
      latchCleared: passed,
      windows: this.results,
      trigger: this.trigger,
      startedAt: this.startedAt,
      completedAt: new Date().toISOString(),
    };
    if (passed) this.safetyLatched = false;
    this.renderComplete();
    this.onLog(passed ? 'system' : 'safety', passed ? 'log.recoveryPassed' : 'log.recoveryFailed');
    this.toast(this.t(passed ? 'recovery.passedToast' : 'recovery.failedToast'), passed ? 'success' : 'error');
    this.onComplete(this.report);
    this.onRunningChange(false);
  }

  renderIdle() {
    this.setStatus('neutral', 'recovery.waiting', 'recovery.idleTitle', 'recovery.idleDetail');
    byId('recoveryEmpty').hidden = false;
    byId('recoveryEmpty').textContent = this.t('recovery.idleEmpty');
    byId('recoveryResults').hidden = true;
    this.updateRunButton();
    this.updateExportButton();
  }

  renderReady() {
    this.setStatus('warning', 'recovery.readyTag', 'recovery.readyTitle', 'recovery.readyDetail');
    byId('recoveryEmpty').hidden = false;
    byId('recoveryEmpty').textContent = this.t('recovery.readyEmpty');
    byId('recoveryResults').hidden = true;
    this.updateRunButton();
    this.updateExportButton();
  }

  renderRunning() {
    this.setStatus('warning', 'recovery.runningTag', 'recovery.checkingTitle', 'recovery.runningDetail');
    byId('recoveryEmpty').hidden = true;
    byId('recoveryResults').hidden = false;
    this.updateRunButton();
    this.updateExportButton();
  }

  renderComplete() {
    const passed = Boolean(this.report?.passed);
    this.setStatus(passed ? 'success' : 'danger', passed ? 'recovery.passedTag' : 'recovery.failedTag',
      passed ? 'recovery.passedTitle' : 'recovery.failedTitle',
      passed ? 'recovery.passedDetail' : 'recovery.failedDetail');
    byId('recoveryEmpty').hidden = true;
    byId('recoveryResults').hidden = false;
    this.updateRunButton();
    this.updateExportButton();
  }

  setStatus(tone, tagKey, titleKey, detailKey) {
    const tag = byId('recoveryStatusTag');
    tag.className = `tag ${tone}`;
    tag.textContent = this.t(tagKey);
    byId('recoveryStatusTitle').textContent = this.t(titleKey);
    byId('recoveryStatusDetail').textContent = this.t(detailKey);
  }

  updateRunButton() {
    byId('recoveryRun').disabled = this.active || this.simulationRunning || !this.safetyLatched;
    byId('recoveryCancel').hidden = !this.active;
    const buttonKey = this.active ? 'recovery.runningButton'
      : this.complete ? (this.safetyLatched ? 'recovery.runAgain' : 'recovery.completeButton') : 'recovery.run';
    byId('recoveryRunText').textContent = this.t(buttonKey);
  }

  updateExportButton() {
    byId('recoveryExport').disabled = !this.complete || this.active || !this.report;
  }

  updateProgress() {
    const count = Math.min(this.consecutiveClean, REQUIRED_CLEAN_WINDOWS);
    byId('recoveryCount').textContent = this.t('recovery.count', { count, total: REQUIRED_CLEAN_WINDOWS });
    byId('recoveryProgress').setAttribute('aria-valuenow', String(count));
    for (let index = 1; index <= REQUIRED_CLEAN_WINDOWS; index += 1) {
      byId(`recoveryClean${index}`).classList.toggle('active', index <= count);
    }
  }

  renderResults() {
    const list = byId('recoveryResults');
    list.replaceChildren();
    list.hidden = this.results.length === 0;
    this.results.forEach((entry) => {
      const item = make('li', `recovery-window${entry.clean ? ' clean' : ' poor'}${entry.lockoutCleared ? ' cleared' : ''}`);
      const heading = make('div', 'recovery-window-heading');
      heading.append(make('strong', '', this.t('recovery.window', { number: entry.window })));
      heading.append(make('span', `tag ${entry.clean ? 'good' : 'danger'}`, this.t(entry.clean ? 'recovery.clean' : 'recovery.poor')));
      const detailKey = entry.lockoutCleared ? 'recovery.windowCleared' : entry.clean ? 'recovery.windowHeld' : 'recovery.windowReset';
      item.append(heading,
        make('p', '', this.t('recovery.windowMetrics', { quality: entry.quality, feature: entry.feature, count: entry.consecutiveClean })),
        make('small', '', this.t(detailKey)));
      list.append(item);
    });
  }

  exportReport() {
    if (!this.complete || !this.report) {
      this.toast(this.t('recovery.noReport'), 'error');
      return;
    }
    try {
      const payload = {
        ...this.report,
        disclaimer: this.t('export.disclaimer'),
        note: this.t('recovery.exportNote'),
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `biobridge-recovery-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.toast(this.t('recovery.exported'));
    } catch {
      this.toast(this.t('recovery.exportError'), 'error');
    }
  }
}
