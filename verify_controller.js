// Verification page controller.
//
// Runs the in-browser verification suite (verify.js) against the reference
// vectors and renders the results. Read-only: no network, no storage, no
// device access.

import { runVerification } from './verify.js';

const byId = (id) => document.getElementById(id);
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

// Display order and labels for each area of coverage.
const GROUP_ORDER = ['hash', 'hmac', 'float', 'crc', 'frame', 'envelope', 'evidence', 'selfTest'];
const GROUP_KEYS = {
  hash: 'verify.group.hash',
  hmac: 'verify.group.hmac',
  float: 'verify.group.float',
  crc: 'verify.group.crc',
  frame: 'verify.group.frame',
  envelope: 'verify.group.envelope',
  evidence: 'verify.group.evidence',
  selfTest: 'verify.group.selfTest',
};

export class VerificationController {
  constructor({ t, toast, downloadTextFile }) {
    this.t = t;
    this.toast = toast;
    this.downloadTextFile = downloadTextFile;
    this.report = null;
    this.running = false;
  }

  init() {
    byId('verifyRun').addEventListener('click', () => this.run());
    byId('verifyExport').addEventListener('click', () => this.exportReport());
    this.renderGroups();
    this.renderResults();
    byId('verifyStatus').textContent = this.t('verify.ready');
  }

  run() {
    if (this.running) return;
    this.running = true;
    byId('verifyRun').disabled = true;
    byId('verifyExport').disabled = true;
    byId('verifyStatus').textContent = this.t('verify.running');
    byId('verifyStatusTag').className = 'tag neutral';
    byId('verifyStatusTag').textContent = this.t('verify.running');
    try {
      const report = runVerification();
      this.report = report;
      this.renderGroups();
      this.renderResults();
      this.updateSummary();
      const failed = report.summary.failed;
      byId('verifyStatus').textContent = this.t(failed ? 'verify.failedStatus' : 'verify.passedStatus', {
        passed: report.summary.passed,
        total: report.summary.total,
        failed,
      });
      byId('verifyStatusTag').className = `tag ${failed ? 'danger' : 'success'}`;
      byId('verifyStatusTag').textContent = this.t(failed ? 'verify.failedTag' : 'verify.passedTag');
      this.toast(this.t(failed ? 'verify.runFailed' : 'verify.runPassed', { count: failed }), failed ? 'error' : 'success');
    } catch (error) {
      console.warn('BioBridge verification suite failed to run', error);
      byId('verifyStatus').textContent = this.t('verify.runError');
      byId('verifyStatusTag').className = 'tag danger';
      byId('verifyStatusTag').textContent = this.t('verify.failedTag');
      this.toast(this.t('verify.runError'), 'error');
    } finally {
      this.running = false;
      byId('verifyRun').disabled = false;
      byId('verifyExport').disabled = !this.report;
    }
  }

  renderGroups() {
    const container = byId('verifyGroupCards');
    container.replaceChildren();
    const groups = this.report?.summary.byGroup || {};
    GROUP_ORDER.forEach((group) => {
      const stats = groups[group] || { passed: 0, failed: 0 };
      const total = stats.passed + stats.failed;
      const card = element('article', 'interlock-gate-card');
      card.id = `verifyGroup-${group}`;
      const top = element('div', 'interlock-gate-top');
      const tone = stats.failed > 0 ? 'danger' : total > 0 ? 'success' : 'neutral';
      const tagText = total === 0
        ? this.t('verify.notRun')
        : stats.failed > 0
          ? this.t('verify.failedTag')
          : this.t('verify.passedTag');
      top.append(element('strong', '', this.t(GROUP_KEYS[group])), element('span', `tag ${tone}`, tagText));
      card.append(top, element('p', '', this.t('verify.groupCount', { passed: stats.passed, total })));
      container.append(card);
    });
  }

  renderResults() {
    const list = byId('verifyResults');
    list.replaceChildren();
    const results = this.report?.results || [];
    byId('verifyEmpty').hidden = results.length > 0;
    list.hidden = results.length === 0;
    results.forEach((result) => {
      const row = element('li', `interlock-result ${result.passed ? 'passed' : 'failed'}`);
      const marker = element('span', 'interlock-result-marker');
      marker.textContent = result.passed ? '✓' : '×';
      marker.setAttribute('aria-hidden', 'true');
      const copy = element('div', 'interlock-result-copy');
      const heading = element('div', 'interlock-result-heading');
      heading.append(
        element('strong', '', result.name),
        element('span', `tag ${result.passed ? 'success' : 'danger'}`, this.t(result.passed ? 'verify.pass' : 'verify.fail')),
      );
      copy.append(heading);
      if (result.passed) {
        copy.append(element('p', '', this.t('verify.matches')));
      } else {
        const detail = element('p', 'verify-mismatch');
        detail.append(element('span', '', `${this.t('verify.expected')}: `), element('code', '', result.expected));
        detail.append(element('span', '', ` · ${this.t('verify.observed')}: `), element('code', '', result.actual));
        copy.append(detail);
      }
      row.append(marker, copy, element('code', 'interlock-output', result.group));
      list.append(row);
    });
  }

  updateSummary() {
    const summary = this.report?.summary || { passed: 0, failed: 0, total: 0 };
    byId('verifyPassedCount').textContent = String(summary.passed);
    byId('verifyFailedCount').textContent = String(summary.failed);
    byId('verifyTotalCount').textContent = String(summary.total);
    const progress = byId('verifyProgress');
    progress.setAttribute('aria-valuenow', String(summary.passed));
    progress.setAttribute('aria-valuemax', String(summary.total));
    byId('verifyProgressMeter').style.width = summary.total ? `${(summary.passed / summary.total) * 100}%` : '0%';
    byId('verifyProgressLabel').textContent = this.t('verify.progress', {
      passed: summary.passed,
      total: summary.total,
    });
  }

  exportReport() {
    if (!this.report) {
      this.toast(this.t('verify.noReport'), 'error');
      return;
    }
    const payload = {
      ...this.report,
      note: this.t('verify.exportNote'),
      authorization: { hardware_authorized: false, command_authorized: false, release_authorized: false },
    };
    const name = `biobridge-verification-${new Date().toISOString().slice(0, 10)}.json`;
    this.downloadTextFile(name, JSON.stringify(payload, null, 2));
  }
}
