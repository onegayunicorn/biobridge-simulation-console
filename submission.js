import {
  submissionInventory,
  submissionFindings,
  submissionClaims,
  submissionExcerpts,
} from './submission_content.js';

const byId = (id) => document.getElementById(id);
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const manifestItems = submissionInventory.filter((item) => item.inManifest !== false);
const manifestPaths = new Set(manifestItems.map((item) => item.path));
const excerptItems = submissionExcerpts.map((item) => ({ ...item, inManifest: manifestPaths.has(item.path) }));

export class SubmissionReviewController {
  constructor({ t, toast, confirm, downloadTextFile }) {
    this.t = t;
    this.toast = toast;
    this.confirm = confirm;
    this.downloadTextFile = downloadTextFile;
    this.storageKey = 'biobridge.submissionReview.v1';
    this.acknowledged = new Set();
    this.activeTab = 'findings';
    this.saveSequence = 0;
    this.saveQueue = Promise.resolve();
  }

  async init() {
    this.bindEvents();
    this.renderFindings();
    this.renderClaims();
    this.renderExcerpts();
    this.renderInventory();
    await this.loadReview();
    this.updateReviewUI();
    this.selectTab('findings');
    byId('submissionManifestCount').textContent = String(manifestItems.length);
    byId('submissionExcerptCount').textContent = String(excerptItems.length);
    byId('submissionListedCount').textContent = String(manifestItems.filter((item) => item.presence === 'listed').length);
    byId('submissionHardwareFlag').textContent = this.t('submission.false');
    byId('submissionCommandFlag').textContent = this.t('submission.false');
    byId('submissionReleaseFlag').textContent = this.t('submission.false');
  }

  bindEvents() {
    const tabs = Array.from(document.querySelectorAll('[data-submission-tab]'));
    tabs.forEach((button, index) => {
      button.addEventListener('click', () => this.selectTab(button.dataset.submissionTab));
      button.addEventListener('keydown', (event) => {
        let nextIndex = null;
        if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
        if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
        if (event.key === 'Home') nextIndex = 0;
        if (event.key === 'End') nextIndex = tabs.length - 1;
        if (nextIndex === null) return;
        event.preventDefault();
        this.selectTab(tabs[nextIndex].dataset.submissionTab);
        tabs[nextIndex].focus();
      });
    });
    byId('submissionSearch').addEventListener('input', () => this.renderInventory());
    byId('submissionGroupFilter').addEventListener('change', () => this.renderInventory());
    byId('submissionPresenceFilter').addEventListener('change', () => this.renderInventory());
    byId('submissionExport').addEventListener('click', () => this.exportReview());
    byId('submissionReset').addEventListener('click', () => this.confirmReset());
    byId('submissionOpenInventory').addEventListener('click', () => {
      this.selectTab('inventory');
      byId('submissionTab-inventory').focus();
    });
  }

  selectTab(tabName) {
    if (!['findings', 'inventory', 'claims', 'excerpts'].includes(tabName)) return;
    this.activeTab = tabName;
    document.querySelectorAll('[data-submission-tab]').forEach((button) => {
      const active = button.dataset.submissionTab === tabName;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('[data-submission-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.submissionPanel !== tabName;
    });
  }

  renderFindings() {
    const container = byId('submissionFindings');
    container.replaceChildren();
    const counts = { critical: 0, high: 0, medium: 0 };
    submissionFindings.forEach((finding) => {
      counts[finding.severity] += 1;
      const card = element('article', `finding-card finding-${finding.severity}`);
      const header = element('div', 'finding-header');
      const severityClass = finding.severity === 'medium' ? 'neutral' : finding.severity === 'high' ? 'warning' : 'danger';
      header.append(element('span', 'finding-code', finding.id), element('span', `tag ${severityClass}`, this.t(`submission.severity.${finding.severity}`)));
      const evidence = element('p', 'finding-implication');
      evidence.append(element('strong', '', this.t('submission.evidenceLabel')), document.createTextNode(` ${this.t(finding.evidenceKey)}`));
      const implication = element('p', 'finding-implication');
      implication.append(element('strong', '', this.t('submission.implicationLabel')), document.createTextNode(` ${this.t(finding.implicationKey)}`));
      card.append(header, element('h3', '', this.t(finding.titleKey)), element('p', '', this.t(finding.descriptionKey)), evidence, implication);
      container.append(card);
    });
    byId('submissionCriticalCount').textContent = String(counts.critical);
    byId('submissionHighCount').textContent = String(counts.high);
    byId('submissionMediumCount').textContent = String(counts.medium);
  }

  renderClaims() {
    const container = byId('submissionClaims');
    container.replaceChildren();
    submissionClaims.forEach((claim) => {
      const row = element('article', 'submission-claim');
      const top = element('div', 'submission-claim-top');
      top.append(element('span', 'finding-code', claim.id.toUpperCase()), element('span', `tag ${claim.status === 'contradicted' ? 'danger' : 'warning'}`, this.t(`submission.claimStatus.${claim.status}`)));
      const value = element('p', 'submission-claim-value');
      value.append(element('strong', '', this.t('submission.claimedValueLabel')), document.createTextNode(` ${this.t(claim.valueKey)}`));
      const assessment = element('p', 'submission-claim-assessment');
      assessment.append(element('strong', '', this.t('submission.reviewLabel')), document.createTextNode(` ${this.t(claim.assessmentKey)}`));
      row.append(top, element('h3', '', this.t(claim.claimKey)), value, assessment);
      container.append(row);
    });
  }

  renderExcerpts() {
    const container = byId('submissionExcerpts');
    container.replaceChildren();
    excerptItems.forEach((item) => {
      const card = element('article', 'submission-excerpt');
      const top = element('div', 'submission-claim-top');
      top.append(element('span', 'finding-code', item.id.toUpperCase()), element('span', `tag ${item.inManifest ? 'neutral' : 'warning'}`, this.t(item.inManifest ? 'submission.inManifest' : 'submission.notInManifest')));
      card.append(top, element('h3', '', this.t(item.titleKey)), element('p', 'submission-path', item.path), element('p', '', this.t(item.summaryKey)));
      const risk = element('p', 'finding-implication');
      risk.append(element('strong', '', this.t('submission.reviewLabel')), document.createTextNode(` ${this.t(item.riskKey)}`));
      card.append(risk);
      container.append(card);
    });
  }

  renderInventory() {
    const query = byId('submissionSearch').value.trim().toLocaleLowerCase();
    const group = byId('submissionGroupFilter').value;
    const presence = byId('submissionPresenceFilter').value;
    const container = byId('submissionInventory');
    container.replaceChildren();
    const rows = submissionInventory.filter((item) => {
      if (group !== 'all' && item.group !== group) return false;
      if (presence === 'notInManifest' && item.inManifest !== false) return false;
      if (presence === 'excerpt' && item.presence !== 'excerpt') return false;
      if (presence === 'listed' && item.presence !== 'listed') return false;
      return !query || `${item.path} ${this.t(item.noteKey)}`.toLocaleLowerCase().includes(query);
    });
    byId('submissionInventoryCount').textContent = this.t('submission.inventoryCount', { visible: rows.length, total: submissionInventory.length });
    byId('submissionInventoryEmpty').hidden = rows.length > 0;
    container.hidden = rows.length === 0;
    rows.forEach((item) => {
      const row = element('article', 'submission-inventory-row');
      const heading = element('div', 'submission-inventory-heading');
      heading.append(element('code', '', item.path), element('span', `tag ${item.presence === 'excerpt' ? 'warning' : 'neutral'}`, this.t(`submission.presence.${item.presence}`)));
      const meta = element('div', 'submission-inventory-meta');
      meta.append(element('span', '', this.t(`submission.groups.${item.group}`)));
      if (item.inManifest === false) meta.append(element('span', 'tag warning', this.t('submission.notInManifest')));
      row.append(heading, meta, element('p', '', this.t(item.noteKey)));
      container.append(row);
    });
  }

  toggleAcknowledged(findingId, checked) {
    if (!submissionFindings.some((finding) => finding.id === findingId)) return;
    if (checked) this.acknowledged.add(findingId);
    else this.acknowledged.delete(findingId);
    this.updateReviewUI();
    void this.persistReview();
  }

  updateReviewUI() {
    const count = submissionFindings.filter((finding) => this.acknowledged.has(finding.id)).length;
    const total = submissionFindings.length;
    const text = this.t('submission.acknowledgedProgress', { count, total });
    byId('submissionProgressText').textContent = text;
    byId('submissionProgressMeter').style.width = `${total ? (count / total) * 100 : 0}%`;
    byId('submissionProgressBar').setAttribute('aria-valuenow', String(count));
    byId('submissionProgressBar').setAttribute('aria-valuetext', text);
    byId('submissionReset').disabled = count === 0;
    document.querySelectorAll('[data-acknowledge-finding]').forEach((checkbox) => {
      const checked = this.acknowledged.has(checkbox.dataset.acknowledgeFinding);
      checkbox.checked = checked;
      checkbox.closest('.submission-acknowledgement')?.classList.toggle('reviewed', checked);
    });
  }

  renderAcknowledgements() {
    const container = byId('submissionAcknowledgements');
    container.replaceChildren();
    submissionFindings.forEach((finding) => {
      const label = element('label', 'submission-acknowledgement');
      const checkbox = element('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.acknowledgeFinding = finding.id;
      checkbox.setAttribute('aria-label', this.t('submission.acknowledgeLabel', { id: finding.id, title: this.t(finding.titleKey) }));
      checkbox.addEventListener('change', () => this.toggleAcknowledged(finding.id, checkbox.checked));
      label.append(checkbox, element('span', '', this.t('submission.acknowledgeText', { id: finding.id })));
      container.append(label);
    });
  }

  async loadReview() {
    this.renderAcknowledgements();
    try {
      const storage = window.miniappsAI?.storage;
      if (!storage) throw new Error('Storage unavailable');
      const raw = await storage.getItem(this.storageKey);
      if (!raw) {
        byId('submissionSaveStatus').textContent = this.t('submission.saveStatus.ready');
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed?.version !== 1 || !Array.isArray(parsed.acknowledged)) throw new Error('Invalid review');
      const validIds = new Set(submissionFindings.map((finding) => finding.id));
      parsed.acknowledged.forEach((id) => { if (validIds.has(id)) this.acknowledged.add(id); });
      byId('submissionSaveStatus').textContent = this.t('submission.saveStatus.loaded');
    } catch {
      this.acknowledged.clear();
      byId('submissionSaveStatus').textContent = this.t('submission.saveStatus.sessionOnly');
      this.toast(this.t('submission.loadError'), 'error');
    }
  }

  persistReview() {
    const sequence = ++this.saveSequence;
    this.saveQueue = this.saveQueue.catch(() => {}).then(() => this.writeReview(sequence));
    return this.saveQueue;
  }

  async writeReview(sequence) {
    if (sequence !== this.saveSequence) return;
    byId('submissionSaveStatus').textContent = this.t('submission.saveStatus.saving');
    let saved = false;
    try {
      const storage = window.miniappsAI?.storage;
      if (!storage) throw new Error('Storage unavailable');
      await storage.setItem(this.storageKey, JSON.stringify({ version: 1, acknowledged: Array.from(this.acknowledged), updatedAt: new Date().toISOString() }));
      saved = true;
    } catch { saved = false; }
    if (sequence !== this.saveSequence) return;
    byId('submissionSaveStatus').textContent = this.t(saved ? 'submission.saveStatus.saved' : 'submission.saveStatus.error');
    if (!saved) this.toast(this.t('submission.saveError'), 'error');
  }

  async clearStoredReview() {
    const sequence = ++this.saveSequence;
    this.acknowledged.clear();
    this.updateReviewUI();
    byId('submissionSaveStatus').textContent = this.t('submission.saveStatus.saving');
    const operation = this.saveQueue.catch(() => {}).then(async () => {
      try {
        const storage = window.miniappsAI?.storage;
        if (!storage) throw new Error('Storage unavailable');
        await storage.removeItem(this.storageKey);
        if (sequence === this.saveSequence) byId('submissionSaveStatus').textContent = this.t('submission.saveStatus.ready');
        return true;
      } catch {
        if (sequence === this.saveSequence) byId('submissionSaveStatus').textContent = this.t('submission.saveStatus.error');
        return false;
      }
    });
    this.saveQueue = operation.then(() => {});
    return operation;
  }

  async confirmReset() {
    const accepted = await this.confirm({ title: this.t('submission.resetTitle'), message: this.t('submission.resetMessage'), confirmLabel: this.t('submission.resetAction') });
    if (!accepted) return;
    const cleared = await this.clearStoredReview();
    this.toast(this.t(cleared ? 'submission.resetDone' : 'submission.resetError'), cleared ? 'success' : 'error');
  }

  exportReview() {
    try {
      const payload = {
        schema: 'biobridge.external-submission-review.v1',
        exported_at: new Date().toISOString(),
        source: this.t('submission.exportSource'),
        review_type: 'STATIC_DOCUMENTATION_REVIEW',
        disposition: 'HOLD_NOT_DEPLOYABLE',
        simulation_only: true,
        hardware_authorized: false,
        command_authorized: false,
        release_authorized: false,
        code_executed: false,
        physical_measurements: false,
        network_accessed: false,
        external_repository_accessed: false,
        health_or_entanglement_claims_validated: false,
        counts: {
          manifest_paths: manifestItems.length,
          supplied_excerpts: excerptItems.length,
          manifest_listed_only: manifestItems.filter((item) => item.presence === 'listed').length,
          unlisted_excerpts: excerptItems.filter((item) => !item.inManifest).length,
        },
        findings: submissionFindings.map((finding) => ({ id: finding.id, severity: finding.severity, status: 'OPEN', documentation_acknowledged: this.acknowledged.has(finding.id) })),
        claims: submissionClaims.map((claim) => ({ id: claim.id, assessment: claim.status, verified: false })),
        inventory: submissionInventory.map((item) => ({ path: item.path, group: item.group, presence: item.presence, in_manifest: item.inManifest !== false, file_verified: false })),
        note: this.t('submission.exportNote'),
      };
      const name = `biobridge-submission-review-${new Date().toISOString().slice(0, 10)}.json`;
      this.downloadTextFile(name, JSON.stringify(payload, null, 2));
    } catch {
      this.toast(this.t('submission.exportError'), 'error');
    }
  }
}
