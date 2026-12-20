import {
  linkedRepos, repoObservationDate, contractFiles, contractFacts, readingPlan, observedPortals,
} from './repos_content.js';
import {
  canonicalJson, sealEnvelope, buildSignedRequest, selfTest, randomHex,
} from './telemetry_crypto.js';

const byId = (id) => document.getElementById(id);
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const STATUS_TAG = {
  public: { className: 'success', key: 'repos.status.public' },
  'not-visible': { className: 'warning', key: 'repos.status.hidden' },
};

const round2 = (value) => Math.round(value * 100) / 100;

function newMessageId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // fall through to the manual v4 shape below
  }
  const hex = randomHex(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// The server parses captured_at with pydantic and re-serialises it to compute the
// seal. Whole-second UTC values round-trip unchanged ("...T22:00:00Z"); a value
// with milliseconds would come back as microseconds and break the seal.
function wholeSecondUtc(date = new Date()) {
  return date.toISOString().replace(/\.\d+Z$/, 'Z');
}

export class RepoBridgeController {
  constructor({ t, toast, copyText, downloadTextFile, kernel }) {
    this.t = t;
    this.toast = toast;
    this.copyText = copyText;
    this.downloadTextFile = downloadTextFile;
    this.kernel = kernel;
    this.request = null;
    this.envelope = null;
  }

  init() {
    this.renderRepos();
    this.renderContract();
    this.renderChannels();
    this.renderPortal();
    byId('bridgeBuild').addEventListener('click', () => this.build());
    byId('bridgeSelfTest').addEventListener('click', () => this.runSelfTest(true));
    byId('bridgeCopy').addEventListener('click', () => this.copy());
    byId('bridgeDownload').addEventListener('click', () => this.download());
    ['bridgeDeviceId', 'bridgeFirmware', 'bridgeSequence', 'bridgeKey'].forEach((id) => {
      byId(id).addEventListener('input', () => this.sync());
    });
    this.runSelfTest(false);
    this.sync();
  }

  renderRepos() {
    const grid = byId('repoGrid');
    grid.replaceChildren();
    linkedRepos.forEach((repo) => {
      const card = element('article', 'card repo-card');
      card.setAttribute('role', 'listitem');
      const status = STATUS_TAG[repo.observed] || { className: 'neutral', key: 'repos.status.hidden' };
      const top = element('div', 'repo-card-top');
      top.append(
        element('strong', '', repo.name),
        element('span', `tag ${status.className}`, this.t(status.key)),
      );
      card.append(top);
      card.append(element('p', '', this.t(repo.descriptionKey)));
      const facts = element('dl', 'repo-facts');
      const rows = [
        ['repos.fact.http', `HTTP ${repo.httpStatus}`],
        ['repos.fact.url', repo.url],
      ];
      if (repo.language) rows.push(['repos.fact.language', repo.language]);
      if (repo.branch) rows.push(['repos.fact.branch', `${repo.branch} @ ${repo.commit}`]);
      if (repo.pushedAt) rows.push(['repos.fact.pushed', repo.pushedAt]);
      if (repo.fileCount) rows.push(['repos.fact.files', this.t('repos.fact.fileCount', { count: repo.fileCount, bytes: repo.totalBytes })]);
      rows.forEach(([key, value]) => {
        const row = element('div');
        row.append(element('dt', '', this.t(key)), element('dd', '', value));
        facts.append(row);
      });
      card.append(facts);
      if (repo.tree && repo.tree.length) {
        const list = element('ul', 'repo-tree');
        repo.tree.forEach((entry) => {
          const item = element('li');
          item.append(element('code', '', entry.path), element('span', '', this.t(entry.noteKey, { files: entry.files })));
          list.append(item);
        });
        card.append(list);
      }
      card.append(element('p', 'repo-detail', this.t(repo.detailKey)));
      grid.append(card);
    });
    byId('reposStatus').textContent = this.t('repos.badge', { date: repoObservationDate });
  }

  renderContract() {
    const list = byId('repoContractList');
    list.replaceChildren();
    contractFacts.forEach((fact) => {
      const row = element('div');
      row.append(element('dt', '', fact.id), element('dd', '', fact.value));
      list.append(row);
    });
    const files = byId('repoFilesList');
    files.replaceChildren();
    contractFiles.forEach((file) => {
      const item = element('li');
      item.append(
        element('code', '', file.path),
        element('span', '', this.t(file.usedKey)),
        element('small', '', this.t('repos.contract.bytes', { bytes: file.size })),
      );
      files.append(item);
    });
  }

  renderChannels() {
    const list = byId('repoChannelList');
    list.replaceChildren();
    readingPlan.forEach((plan) => {
      const item = element('li');
      item.append(
        element('code', '', plan.channel),
        element('span', '', this.t(plan.sourceKey)),
        element('small', '', this.t('repos.plan.unit', { unit: plan.unit, precision: plan.precision })),
      );
      list.append(item);
    });
  }

  renderPortal() {
    const list = byId('repoPortalList');
    list.replaceChildren();
    observedPortals.forEach((portal) => {
      const item = element('li');
      item.append(element('strong', '', portal.name), element('code', '', portal.url));
      const routes = element('span', 'repo-portal-routes');
      portal.routes.forEach((route) => {
        routes.append(element('code', '', `${route.path} · ${route.title}`));
      });
      item.append(routes, element('small', '', this.t(portal.detailKey)));
      list.append(item);
    });
  }

  runSelfTest(announce) {
    const result = selfTest();
    const node = byId('bridgeSelfTestResult');
    node.textContent = this.t(result.pass ? 'repos.selfTest.pass' : 'repos.selfTest.fail');
    node.className = `bridge-test ${result.pass ? 'pass' : 'fail'}`;
    node.dataset.pass = String(result.pass);
    if (announce) this.toast(this.t(result.pass ? 'repos.selfTest.passToast' : 'repos.selfTest.failToast'), result.pass ? 'success' : 'error');
    return result.pass;
  }

  collectConfig() {
    const deviceId = byId('bridgeDeviceId').value.trim();
    const firmware = byId('bridgeFirmware').value.trim();
    const sequence = Number.parseInt(byId('bridgeSequence').value, 10);
    const secret = byId('bridgeKey').value;
    return { deviceId, firmware, sequence, secret };
  }

  validate(config) {
    if (!/^[a-zA-Z0-9._-]{1,64}$/.test(config.deviceId)) return 'repos.error.device';
    if (config.firmware.length < 1 || config.firmware.length > 128) return 'repos.error.firmware';
    if (!Number.isInteger(config.sequence) || config.sequence < 0) return 'repos.error.sequence';
    if (!config.secret) return 'repos.error.key';
    return null;
  }

  lastWindow() {
    const window = this.kernel?.state?.lastWindow;
    return window && Number.isFinite(window.feature) && Number.isFinite(window.quality) ? window : null;
  }

  build() {
    const config = this.collectConfig();
    const problem = this.validate(config);
    if (problem) {
      this.toast(this.t(problem), 'error');
      return;
    }
    const window = this.lastWindow();
    if (!window) {
      this.toast(this.t('repos.error.noWindow'), 'error');
      return;
    }
    try {
      const quality = round2(Math.max(0, Math.min(1, window.quality / 100)));
      const readings = [
        { channel_id: 'kernel.feature', value: Number(window.feature), unit: 'score', precision: 2, uncertainty: 0.01, quality },
        { channel_id: 'kernel.quality', value: Number(window.quality), unit: 'percent', precision: 0, uncertainty: 0, quality },
        { channel_id: 'kernel.output', value: window.output ? 1 : 0, unit: 'boolean', precision: 0, uncertainty: 0, quality },
      ];
      const envelope = {
        schema_version: 'telemetry.v1',
        message_id: newMessageId(),
        device_id: config.deviceId,
        firmware_version: config.firmware,
        sequence: config.sequence,
        captured_at: wholeSecondUtc(),
        status: 'SIMULATED',
        readings,
      };
      const seal = sealEnvelope(envelope);
      const sealed = {
        ...envelope,
        evidence_seal: { algorithm: 'SHA3-256', canonicalization: 'JCS-like-sorted-json', hash: seal },
      };
      const timestamp = String(Math.floor(Date.now() / 1000));
      const nonce = randomHex(12);
      const request = buildSignedRequest({
        envelope: sealed, deviceId: config.deviceId, timestamp, nonce, secret: config.secret,
      });
      this.envelope = sealed;
      this.request = { ...request, timestamp, nonce, window };
      const headerLines = Object.entries(request.headers).map(([key, value]) => `${key}: ${value}`);
      byId('bridgePreview').textContent = `${this.t('repos.requestLine')}\n${headerLines.join('\n')}\n\n${request.body}`;
      byId('bridgeEmpty').hidden = true;
      byId('bridgePreview').hidden = false;
      byId('bridgeMeta').textContent = this.t('repos.meta', {
        sequence: sealed.sequence,
        messageId: sealed.message_id,
        seal,
        window: window.windows,
        feature: window.feature,
        quality: window.quality,
      });
      this.toast(this.t('repos.built'));
    } catch (error) {
      console.warn('BioBridge repo bridge build failed', error);
      this.toast(this.t('repos.error.build'), 'error');
    }
    this.sync();
  }

  copy() {
    if (!this.request) return;
    const headerLines = Object.entries(this.request.headers).map(([key, value]) => `${key}: ${value}`);
    const text = `${this.t('repos.requestLine')}\n${headerLines.join('\n')}\n\n${this.request.body}`;
    this.copyText(text, this.t('repos.copied'), this.t('repos.copyError'));
  }

  download() {
    if (!this.request || !this.envelope) return;
    try {
      const payload = {
        schema: 'biobridge.repo-bridge-request.v1',
        exported_at: new Date().toISOString(),
        target: { method: 'POST', path: '/v1/telemetry', sent: false },
        headers: this.request.headers,
        body: this.request.body,
        envelope: this.envelope,
        source_window: {
          windows: this.request.window.windows,
          feature: this.request.window.feature,
          quality: this.request.window.quality,
          virtual_output: this.request.window.output ? '0x01' : '0x00',
        },
        data_class: 'SYNTHETIC_KERNEL_WINDOW',
        authorization: { hardware_authorized: false, command_authorized: false, release_authorized: false },
        note: this.t('repos.exportNote'),
      };
      const name = `biobridge-telemetry-request-${new Date().toISOString().slice(0, 10)}.json`;
      this.downloadTextFile(name, JSON.stringify(payload, null, 2));
    } catch {
      this.toast(this.t('repos.error.export'), 'error');
    }
  }

  refresh() {
    this.sync();
  }

  sync() {
    const window = this.lastWindow();
    const config = this.collectConfig();
    const problem = this.validate(config);
    const ready = Boolean(window) && !problem;
    byId('bridgeBuild').disabled = !ready;
    byId('bridgeCopy').disabled = !this.request;
    byId('bridgeDownload').disabled = !this.request;
    const tag = byId('bridgeWindowTag');
    if (window) {
      tag.className = 'tag good';
      tag.textContent = this.t('repos.window.ready', { windows: window.windows });
    } else {
      tag.className = 'tag neutral';
      tag.textContent = this.t('repos.window.none');
    }
    let hintKey = 'repos.hint.ready';
    if (problem) hintKey = problem;
    else if (!window) hintKey = 'repos.error.noWindow';
    byId('bridgeHint').textContent = this.t(hintKey);
  }
}

// Exposed for the documentation screen and future modules that need the same
// canonical form without duplicating the formatting rules.
export function previewCanonical(envelope) {
  return canonicalJson(envelope);
}
