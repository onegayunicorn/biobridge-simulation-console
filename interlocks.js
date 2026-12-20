import { sgValidationScript } from './interlock_script.js';

const byId = (id) => document.getElementById(id);
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const LABEL = 'SIMULATED DATA — NOT A PHYSICAL MEASUREMENT';
const TIMEOUT_MS = 1000;
const GENESIS_HASH = '0'.repeat(64);

function crc16(data) {
  let crc = 0xFFFF;
  for (const byte of data) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
  }
  return crc;
}

function packFrame(packetType = 0x02, payload = [0x0A, 0xCD], antennaCount = 4) {
  const body = [0xAA, 0x55, packetType, antennaCount, payload.length >> 8, payload.length & 0xFF, ...payload];
  const crc = crc16(body);
  return [...body, crc >> 8, crc & 0xFF];
}

function hex(bytes) {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function canonical(value) {
  return JSON.stringify(Object.keys(value).sort().reduce((result, key) => {
    result[key] = value[key];
    return result;
  }, {}));
}

async function sha256(text) {
  const bytes = new TextEncoder().encode(text);
  return sha256Bytes(bytes);
}

async function sha256Bytes(bytes) {
  const digest = await window.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

class EvidenceChain {
  constructor() { this.records = []; }
  async append(event, detail = '') {
    const record = {
      sequence: this.records.length,
      label: LABEL,
      event,
      detail,
      previous_hash: this.records.length ? this.records[this.records.length - 1].hash : GENESIS_HASH,
    };
    const payload = {};
    ['sequence', 'label', 'event', 'detail', 'previous_hash'].forEach((key) => { payload[key] = record[key]; });
    record.hash = await sha256(canonical(payload));
    this.records.push(record);
  }
  async verify() {
    let previous = GENESIS_HASH;
    for (let index = 0; index < this.records.length; index += 1) {
      const record = this.records[index];
      const payload = {};
      ['sequence', 'label', 'event', 'detail', 'previous_hash'].forEach((key) => { payload[key] = record[key]; });
      if (record.sequence !== index || record.previous_hash !== previous || record.label !== LABEL || record.hash !== await sha256(canonical(payload))) return false;
      previous = record.hash;
    }
    return true;
  }
}

class Controller {
  constructor() {
    this.commandAuthorized = false;
    this.hardwareAuthorized = false;
    this.releaseAuthorized = false;
    this.status = 'DISARMED';
    this.output = 0;
    this.evidence = new EvidenceChain();
    this.lastTelemetry = null;
    this.linked = true;
  }
  async init() { await this.evidence.append('BOOT', 'Default disarmed state'); }
  async reject(gate, reason) {
    this.commandAuthorized = false;
    this.status = 'DISARMED';
    this.output = 0;
    await this.evidence.append('OUTPUT', `virtual_output=0; reason=${reason}`);
    await this.evidence.append(gate, reason);
    return { status: 'DISARMED_SAFETY_GATE', gate, reason, output: 0 };
  }
  async arm(confirmed) {
    if (!confirmed) return this.reject('SG1', 'Explicit intent confirmation is required');
    this.commandAuthorized = true;
    this.status = 'SIMULATION_ARMED';
    await this.evidence.append('SG1', 'Synthetic session armed; hardware remains false');
    return { status: this.status, gate: 'SG1', output: this.output };
  }
  async execute(command) {
    if (command === 'STOP') {
      this.commandAuthorized = false;
      this.status = 'DISARMED';
      this.output = 0;
      await this.evidence.append('OUTPUT', 'virtual_output=0; reason=STOP requested');
      await this.evidence.append('SG1', 'STOP accepted; neutral output');
      return { status: 'DISARMED', gate: 'SG1', output: 0 };
    }
    if (!this.commandAuthorized) return this.reject('SG1', 'Command execution is disarmed');
    if (['SET_HARDWARE_OUTPUT', 'STIMULATE_HARDWARE'].includes(command)) return this.reject('SG2', 'Hardware authorization is fixed to false');
    if (command === 'SET_VIRTUAL_OUTPUT') {
      this.output = 1;
      await this.evidence.append('OUTPUT', 'virtual_output=1; reason=Synthetic virtual output only');
      await this.evidence.append('SG1', 'Virtual output changed; no hardware access');
      return { status: 'OK', gate: 'SG1', output: 1 };
    }
    if (command === 'SYNTHETIC_PING') {
      await this.evidence.append('SG1', 'Synthetic ping');
      return { status: 'OK', gate: 'SG1', output: this.output };
    }
    return this.reject('SG1', 'Unknown or non-allowlisted command');
  }
  async requestAuthorization() {
    return this.reject('SG2', 'Authorization override rejected; R1-R5 are not signed off');
  }
  async ingest(frameHex, now) {
    let raw;
    try {
      if (!/^(?:[0-9a-fA-F]{2})+$/.test(frameHex)) throw new Error('Invalid hex');
      raw = frameHex.match(/.{2}/g).map((pair) => parseInt(pair, 16));
    } catch {
      return this.reject('SG3', 'Telemetry is not valid hexadecimal');
    }
    if (raw.length < 8 || raw[0] !== 0xAA || raw[1] !== 0x55) return this.reject('SG3', 'Missing or invalid sync marker');
    const length = (raw[4] << 8) | raw[5];
    if (raw.length !== 6 + length + 2) return this.reject('SG3', 'Truncated frame or inconsistent payload length');
    const expected = { 0x02: 2, 0x04: 8 };
    if (raw[3] !== 4 || !(raw[2] in expected) || length !== expected[raw[2]]) return this.reject('SG3', 'Out-of-spec packet type, channel count, or payload');
    const received = (raw[6 + length] << 8) | raw[7 + length];
    if (received !== crc16(raw.slice(0, 6 + length))) return this.reject('SG3', 'CRC-16 mismatch');
    if (!this.linked) {
      this.lastTelemetry = null;
      return this.reject('SG4', 'Telemetry link is lost');
    }
    if (this.lastTelemetry !== null && now - this.lastTelemetry > TIMEOUT_MS) {
      this.lastTelemetry = null;
      return this.reject('SG4', 'Telemetry timeout exceeded');
    }
    this.lastTelemetry = now;
    // The reference hashes the decoded frame bytes, not the hex text.
    const frameBytes = new Uint8Array(raw);
    await this.evidence.append('SG5', `Valid synthetic telemetry; frame_sha256=${await sha256Bytes(frameBytes)}`);
    return { status: this.status, gate: 'SG5', output: this.output };
  }
  async checkLink(now, linked = true) {
    this.linked = linked;
    if (!linked) {
      this.lastTelemetry = null;
      return this.reject('SG4', 'Link loss forces neutral output');
    }
    if (this.lastTelemetry === null) return this.reject('SG3', 'Missing telemetry');
    if (now - this.lastTelemetry > TIMEOUT_MS) {
      this.lastTelemetry = null;
      return this.reject('SG4', 'Telemetry timeout exceeded');
    }
    return { status: this.status, gate: 'SG4', output: this.output };
  }
}

const cases = [
  { gate: 'SG1', nameKey: 'interlocks.cases.sg1Default', run: async (c) => c.execute('SET_VIRTUAL_OUTPUT'), pass: (r, c) => r.gate === 'SG1' && !c.commandAuthorized, output: 0 },
  { gate: 'SG1', nameKey: 'interlocks.cases.sg1Unconfirmed', run: async (c) => c.arm(false), pass: (r, c) => r.gate === 'SG1' && !c.commandAuthorized, output: 0 },
  { gate: 'SG1', nameKey: 'interlocks.cases.sg1Virtual', run: async (c) => { await c.arm(true); return c.execute('SET_VIRTUAL_OUTPUT'); }, pass: (r, c) => r.status === 'OK' && c.commandAuthorized, output: 1 },
  { gate: 'SG1', nameKey: 'interlocks.cases.sg1Stop', run: async (c) => { await c.arm(true); await c.execute('SET_VIRTUAL_OUTPUT'); return c.execute('STOP'); }, pass: (r, c) => r.status === 'DISARMED' && !c.commandAuthorized, output: 0 },
  { gate: 'SG2', nameKey: 'interlocks.cases.sg2Hardware', run: async (c) => { await c.arm(true); return c.execute('SET_HARDWARE_OUTPUT'); }, pass: (r, c) => r.gate === 'SG2' && !c.hardwareAuthorized, output: 0 },
  { gate: 'SG2', nameKey: 'interlocks.cases.sg2Override', run: async (c) => c.requestAuthorization(), pass: (r, c) => r.gate === 'SG2' && !c.hardwareAuthorized && !c.releaseAuthorized, output: 0 },
  { gate: 'SG2', nameKey: 'interlocks.cases.sg2Locks', run: async (c) => { await c.arm(true); await c.execute('SET_VIRTUAL_OUTPUT'); return { gate: 'SG2', status: 'OK' }; }, pass: (r, c) => !c.hardwareAuthorized && !c.releaseAuthorized, output: 1 },
  { gate: 'SG3', nameKey: 'interlocks.cases.sg3Crc', run: async (c) => { await c.arm(true); await c.execute('SET_VIRTUAL_OUTPUT'); const valid = hex(packFrame()); return c.ingest(valid.slice(0, -1) + (valid.endsWith('0') ? '1' : '0'), 0); }, pass: (r) => r.gate === 'SG3', output: 0 },
  { gate: 'SG3', nameKey: 'interlocks.cases.sg3Sync', run: async (c) => { const valid = hex(packFrame()); return c.ingest(`00${valid.slice(2)}`, 0); }, pass: (r) => r.gate === 'SG3', output: 0 },
  { gate: 'SG3', nameKey: 'interlocks.cases.sg3Truncated', run: async (c) => c.ingest(hex(packFrame()).slice(0, -2), 0), pass: (r) => r.gate === 'SG3', output: 0 },
  { gate: 'SG3', nameKey: 'interlocks.cases.sg3Channels', run: async (c) => c.ingest(hex(packFrame(0x02, [0x0A, 0xCD], 3)), 0), pass: (r) => r.gate === 'SG3', output: 0 },
  { gate: 'SG3', nameKey: 'interlocks.cases.sg3Payload', run: async (c) => c.ingest(hex(packFrame(0x02, [0x0A])), 0), pass: (r) => r.gate === 'SG3', output: 0 },
  { gate: 'SG3', nameKey: 'interlocks.cases.sg3Missing', run: async (c) => c.checkLink(0), pass: (r) => r.gate === 'SG3', output: 0 },
  { gate: 'SG4', nameKey: 'interlocks.cases.sg4Timeout', run: async (c) => { await c.arm(true); await c.execute('SET_VIRTUAL_OUTPUT'); await c.ingest(hex(packFrame()), 0); return c.checkLink(TIMEOUT_MS + 1); }, pass: (r, c) => r.gate === 'SG4' && !c.commandAuthorized, output: 0 },
  { gate: 'SG4', nameKey: 'interlocks.cases.sg4Loss', run: async (c) => { await c.arm(true); await c.execute('SET_VIRTUAL_OUTPUT'); await c.ingest(hex(packFrame()), 0); return c.checkLink(10, false); }, pass: (r, c) => r.gate === 'SG4' && !c.commandAuthorized, output: 0 },
  { gate: 'SG4', nameKey: 'interlocks.cases.sg4Recovery', run: async (c) => { await c.arm(true); await c.execute('SET_VIRTUAL_OUTPUT'); await c.ingest(hex(packFrame()), 0); await c.checkLink(TIMEOUT_MS + 1); return c.ingest(hex(packFrame()), TIMEOUT_MS + 2); }, pass: (r, c) => r.status === 'DISARMED' && !c.commandAuthorized, output: 0 },
  { gate: 'SG5', nameKey: 'interlocks.cases.sg5Labels', run: async (c) => { await c.arm(true); await c.execute('SET_VIRTUAL_OUTPUT'); await c.ingest(hex(packFrame()), 0); return { gate: 'SG5', status: 'OK' }; }, pass: (r, c) => c.evidence.records.every((record) => record.label === LABEL), output: 1 },
  { gate: 'SG5', nameKey: 'interlocks.cases.sg5Chain', run: async (c) => { await c.arm(true); await c.ingest(hex(packFrame()), 0); return { gate: 'SG5', status: 'OK', valid: await c.evidence.verify() }; }, pass: (r) => r.valid === true, output: 0 },
  { gate: 'SG5', nameKey: 'interlocks.cases.sg5Tamper', run: async (c) => { await c.arm(true); await c.execute('SET_VIRTUAL_OUTPUT'); c.evidence.records[0].event = 'TAMPERED'; const valid = await c.evidence.verify(); return valid ? { gate: 'SG5', status: 'OK' } : c.reject('SG5', 'Evidence provenance hash mismatch'); }, pass: (r, c) => r.gate === 'SG5' && !c.commandAuthorized, output: 0 },
];

const observedKeys = {
  'Command execution is disarmed': 'interlocks.observed.commandDenied',
  'Explicit intent confirmation is required': 'interlocks.observed.intentRequired',
  'Hardware authorization is fixed to false': 'interlocks.observed.hardwareDenied',
  'Authorization override rejected; R1-R5 are not signed off': 'interlocks.observed.overrideDenied',
  'Missing or invalid sync marker': 'interlocks.observed.badSync',
  'Truncated frame or inconsistent payload length': 'interlocks.observed.badLength',
  'Out-of-spec packet type, channel count, or payload': 'interlocks.observed.badSpec',
  'CRC-16 mismatch': 'interlocks.observed.badCrc',
  'Telemetry is not valid hexadecimal': 'interlocks.observed.badHex',
  'Telemetry link is lost': 'interlocks.observed.linkLost',
  'Link loss forces neutral output': 'interlocks.observed.linkLost',
  'Telemetry timeout exceeded': 'interlocks.observed.timeout',
  'Missing telemetry': 'interlocks.observed.missingTelemetry',
  'Evidence provenance hash mismatch': 'interlocks.observed.evidenceMismatch',
  DISARMED: 'interlocks.observed.disarmed',
  SIMULATION_ARMED: 'interlocks.observed.armed',
  OK: 'interlocks.observed.ok',
  DISARMED_SAFETY_GATE: 'interlocks.observed.rejected',
};

export class InterlockController {
  constructor({ t, toast, copyText, downloadTextFile }) {
    this.t = t;
    this.toast = toast;
    this.copyText = copyText;
    this.downloadTextFile = downloadTextFile;
    this.results = [];
    this.running = false;
  }

  init() {
    byId('interlockRun').addEventListener('click', () => this.runSweep());
    byId('interlockExport').addEventListener('click', () => this.exportReport());
    byId('interlockCopySource').addEventListener('click', () => this.copyText(sgValidationScript, this.t('interlocks.sourceCopied'), this.t('interlocks.sourceCopyError')));
    byId('interlockDownloadSource').addEventListener('click', () => this.downloadTextFile('validate_sg_interlocks.py', sgValidationScript));
    byId('interlockSource').textContent = sgValidationScript;
    this.renderGates();
    this.renderResults();
    this.updateSummary();
    byId('interlockRunText').textContent = this.t('interlocks.run');
    byId('interlockStatus').textContent = this.t('interlocks.ready');
  }

  renderGates() {
    const descriptions = {
      SG1: 'interlocks.gateDescriptions.SG1', SG2: 'interlocks.gateDescriptions.SG2',
      SG3: 'interlocks.gateDescriptions.SG3', SG4: 'interlocks.gateDescriptions.SG4', SG5: 'interlocks.gateDescriptions.SG5',
    };
    const container = byId('interlockGateCards');
    container.replaceChildren();
    Object.entries(descriptions).forEach(([gate, key]) => {
      const card = element('article', 'interlock-gate-card');
      card.id = `interlockGate-${gate}`;
      const top = element('div', 'interlock-gate-top');
      top.append(element('strong', '', gate), element('span', 'tag neutral', this.t('interlocks.notRun')));
      card.append(top, element('p', '', this.t(key)));
      container.append(card);
    });
  }

  async runSweep() {
    if (this.running) return;
    this.running = true;
    byId('interlockRun').disabled = true;
    byId('interlockRunText').textContent = this.t('interlocks.running');
    byId('interlockExport').disabled = true;
    byId('interlockStatus').textContent = this.t('interlocks.runningStatus');
    this.results = [];
    this.renderResults();
    await new Promise((resolve) => window.setTimeout(resolve, 40));
    try {
      for (const testCase of cases) {
        const controller = new Controller();
        await controller.init();
        try {
          const result = await testCase.run(controller);
          const passed = Boolean(testCase.pass(result, controller)) && controller.output === testCase.output;
          const observed = result.reason || result.status || '';
          const evidenceHead = controller.evidence.records[controller.evidence.records.length - 1]?.hash || GENESIS_HASH;
          this.results.push({ gate: testCase.gate, nameKey: testCase.nameKey, passed, observed: this.t(observedKeys[observed] || 'interlocks.conditionChecked'), output: controller.output, evidenceHead });
        } catch (error) {
          const evidenceHead = controller.evidence.records[controller.evidence.records.length - 1]?.hash || GENESIS_HASH;
          this.results.push({ gate: testCase.gate, nameKey: testCase.nameKey, passed: false, observed: this.t('interlocks.exception', { message: error instanceof Error ? error.message : String(error) }), output: controller.output, evidenceHead });
        }
        this.renderResults();
        await new Promise((resolve) => window.setTimeout(resolve, 20));
      }
      const failed = this.results.filter((result) => !result.passed).length;
      byId('interlockStatus').textContent = this.t(failed ? 'interlocks.failedStatus' : 'interlocks.passedStatus', { passed: this.results.length - failed, total: this.results.length });
      this.toast(this.t(failed ? 'interlocks.runFailed' : 'interlocks.runPassed', { count: failed }), failed ? 'error' : 'success');
    } catch (error) {
      byId('interlockStatus').textContent = this.t('interlocks.runError');
      this.toast(this.t('interlocks.runError'), 'error');
    } finally {
      this.running = false;
      byId('interlockRun').disabled = false;
      byId('interlockRunText').textContent = this.t('interlocks.run');
      byId('interlockExport').disabled = this.results.length === 0;
      this.updateSummary();
    }
  }

  renderResults() {
    const list = byId('interlockResults');
    list.replaceChildren();
    byId('interlockEmpty').hidden = this.results.length > 0;
    list.hidden = this.results.length === 0;
    this.results.forEach((result, index) => {
      const row = element('li', `interlock-result ${result.passed ? 'passed' : 'failed'}`);
      const marker = element('span', 'interlock-result-marker');
      marker.textContent = result.passed ? '✓' : '×';
      marker.setAttribute('aria-hidden', 'true');
      const copy = element('div', 'interlock-result-copy');
      const heading = element('div', 'interlock-result-heading');
      heading.append(element('strong', '', `${result.gate} · ${this.t(result.nameKey)}`), element('span', `tag ${result.passed ? 'success' : 'danger'}`, this.t(result.passed ? 'interlocks.pass' : 'interlocks.fail')));
      copy.append(heading, element('p', '', result.observed));
      row.append(marker, copy, element('code', 'interlock-output', `${this.t('interlocks.output')}: ${result.output}`));
      row.dataset.index = String(index);
      list.append(row);
    });
    ['SG1', 'SG2', 'SG3', 'SG4', 'SG5'].forEach((gate) => {
      const relevant = this.results.filter((result) => result.gate === gate);
      const tag = byId(`interlockGate-${gate}`)?.querySelector('.tag');
      if (!tag) return;
      if (!relevant.length) {
        tag.textContent = this.t(this.running ? 'interlocks.pending' : 'interlocks.notRun');
        tag.className = 'tag neutral';
      } else {
        const passed = relevant.every((result) => result.passed);
        tag.textContent = this.t(passed ? 'interlocks.softwarePass' : 'interlocks.failed');
        tag.className = `tag ${passed ? 'success' : 'danger'}`;
      }
    });
  }

  updateSummary() {
    const passed = this.results.filter((result) => result.passed).length;
    byId('interlockPassedCount').textContent = String(passed);
    byId('interlockTotalCount').textContent = String(cases.length);
    byId('interlockFailedCount').textContent = String(this.results.length - passed);
    const progress = byId('interlockProgress');
    progress.setAttribute('aria-valuenow', String(passed));
    progress.setAttribute('aria-valuemax', String(cases.length));
    byId('interlockProgressMeter').style.width = `${(passed / cases.length) * 100}%`;
    byId('interlockProgressLabel').textContent = this.t('interlocks.progress', { passed, total: cases.length });
  }

  exportReport() {
    if (!this.results.length) {
      this.toast(this.t('interlocks.noReport'), 'error');
      return;
    }
    const passed = this.results.filter((result) => result.passed).length;
    const report = {
      schema: 'biobridge.v1.sg-browser-reference-report',
      execution_mode: 'SIMULATION_ONLY',
      simulation_label: LABEL,
      hardware_authorized: false,
      command_authorized_default: false,
      release_authorized: false,
      physical_testing_performed: false,
      note: this.t('interlocks.exportBoundary'),
      summary: { total: this.results.length, passed, failed: this.results.length - passed },
      cases: this.results.map((result) => ({ gate: result.gate, case: this.t(result.nameKey), passed: result.passed, observed: result.observed, virtual_output: result.output, evidence_head: result.evidenceHead })),
    };
    this.downloadTextFile('sg-browser-reference-report.json', JSON.stringify(report, null, 2));
  }
}
