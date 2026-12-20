import {
  productionBom,
  productionFindings,
  productionStations,
  productionGates,
} from './production_content.js';

const byId = (id) => document.getElementById(id);
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export class ProductionReviewController {
  constructor({ t, toast, confirm }) {
    this.t = t;
    this.toast = toast;
    this.confirm = confirm;
    this.storageKey = 'biobridge.productionReview.v1';
    this.reviewed = new Set();
    this.activeTab = 'review';
    this.saveSequence = 0;
    this.saveQueue = Promise.resolve();
    this.allItems = [...productionStations, ...productionGates];
  }

  async init() {
    this.bindEvents();
    byId('productionSaveStatus').textContent = this.t('production.saveStatus.ready');
    await this.loadReview();
    this.renderFindings();
    this.renderBom();
    this.renderChecklist('stations');
    this.renderChecklist('gates');
    this.updateProgress();
    this.selectTab('review');
    byId('productionHardwareFlag').textContent = this.t('production.flagFalse');
    byId('productionCommandFlag').textContent = this.t('production.flagFalse');
    byId('productionReleaseFlag').textContent = this.t('production.flagFalse');
  }

  bindEvents() {
    const tabs = Array.from(document.querySelectorAll('[data-production-tab]'));
    tabs.forEach((button, index) => {
      button.addEventListener('click', () => this.selectTab(button.dataset.productionTab));
      button.addEventListener('keydown', (event) => {
        let nextIndex = null;
        if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
        if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
        if (event.key === 'Home') nextIndex = 0;
        if (event.key === 'End') nextIndex = tabs.length - 1;
        if (nextIndex === null) return;
        event.preventDefault();
        this.selectTab(tabs[nextIndex].dataset.productionTab);
        tabs[nextIndex].focus();
      });
    });
    byId('productionOpenChecklist').addEventListener('click', () => {
      this.selectTab('stations');
      byId('productionTab-stations').focus();
    });
    byId('productionExportButton').addEventListener('click', () => this.exportReview());
    byId('productionResetButton').addEventListener('click', () => this.confirmReset());
  }

  selectTab(tabName) {
    if (!['review', 'bom', 'stations', 'gates'].includes(tabName)) return;
    this.activeTab = tabName;
    document.querySelectorAll('[data-production-tab]').forEach((button) => {
      const active = button.dataset.productionTab === tabName;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('[data-production-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.productionPanel !== tabName;
    });
  }

  renderFindings() {
    const container = byId('productionFindings');
    container.replaceChildren();
    const counts = { critical: 0, high: 0, medium: 0 };
    productionFindings.forEach((finding) => {
      counts[finding.severity] += 1;
      const card = element('article', `finding-card finding-${finding.severity}`);
      const header = element('div', 'finding-header');
      const severityClass = finding.severity === 'medium' ? 'neutral' : finding.severity === 'high' ? 'warning' : 'danger';
      header.append(
        element('span', 'finding-code', finding.id),
        element('span', `tag ${severityClass}`, this.t(`production.severity.${finding.severity}`)),
      );
      const implication = element('p', 'finding-implication');
      implication.append(
        element('strong', '', this.t('production.findings.implicationLabel')),
        document.createTextNode(` ${this.t(finding.implicationKey)}`),
      );
      card.append(
        header,
        element('h3', '', this.t(finding.titleKey)),
        element('p', '', this.t(finding.descriptionKey)),
        implication,
      );
      container.append(card);
    });
    byId('productionCriticalCount').textContent = String(counts.critical);
    byId('productionHighCount').textContent = String(counts.high);
    byId('productionMediumCount').textContent = String(counts.medium);
  }

  renderBom() {
    const container = byId('productionBomList');
    container.replaceChildren();
    productionBom.forEach((item) => {
      const row = element('article', 'bom-row');
      const heading = element('div', 'bom-row-heading');
      heading.append(
        element('h3', '', this.t(item.nameKey)),
        element('span', 'tag warning', this.t('production.unvalidated')),
      );
      const claim = element('p', 'bom-claim');
      claim.append(
        element('strong', '', this.t('production.bom.claimLabel')),
        document.createTextNode(` ${this.t(item.claimKey)}`),
      );
      const status = element('p', 'bom-status');
      status.append(
        element('strong', '', this.t('production.bom.reviewLabel')),
        document.createTextNode(` ${this.t(item.statusKey)}`),
      );
      row.append(heading, claim, status);
      container.append(row);
    });
  }

  renderChecklist(type) {
    const items = type === 'stations' ? productionStations : productionGates;
    const container = byId(type === 'stations' ? 'productionStationList' : 'productionGateList');
    container.replaceChildren();
    items.forEach((item) => {
      const checked = this.reviewed.has(item.id);
      const card = element('article', `checklist-item${checked ? ' reviewed' : ''}`);
      const header = element('div', 'checklist-item-header');
      header.append(
        element('span', 'checklist-code', item.code),
        element('span', 'tag warning', this.t('production.physicalStatus')),
      );
      const evidence = element('p', 'checklist-evidence');
      evidence.append(
        element('strong', '', this.t('production.evidenceLabel')),
        document.createTextNode(` ${this.t(item.evidenceKey)}`),
      );
      const label = element('label', 'review-check');
      const checkbox = element('input');
      checkbox.type = 'checkbox';
      checkbox.checked = checked;
      checkbox.setAttribute('aria-label', this.t('production.checkboxLabel', {
        code: item.code,
        title: this.t(item.titleKey),
      }));
      checkbox.addEventListener('change', () => {
        this.setReviewed(item.id, checkbox.checked);
        card.classList.toggle('reviewed', checkbox.checked);
      });
      label.append(checkbox, element('span', '', this.t('production.documentationReviewed')));
      card.append(
        header,
        element('h3', '', this.t(item.titleKey)),
        element('p', '', this.t(item.descriptionKey)),
        evidence,
        label,
      );
      container.append(card);
    });
  }

  setReviewed(itemId, checked) {
    if (!this.allItems.some((item) => item.id === itemId)) return;
    if (checked) this.reviewed.add(itemId);
    else this.reviewed.delete(itemId);
    this.updateProgress();
    void this.persistReview();
  }

  updateProgress() {
    const validReviewed = this.allItems.filter((item) => this.reviewed.has(item.id)).length;
    const stationReviewed = productionStations.filter((item) => this.reviewed.has(item.id)).length;
    const gateReviewed = productionGates.filter((item) => this.reviewed.has(item.id)).length;
    const total = this.allItems.length;
    const progressText = this.t('production.progress', { reviewed: validReviewed, total });
    byId('productionProgressText').textContent = progressText;
    byId('productionProgressMeter').style.width = `${total ? (validReviewed / total) * 100 : 0}%`;
    byId('productionProgressBar').setAttribute('aria-valuenow', String(validReviewed));
    byId('productionProgressBar').setAttribute('aria-valuetext', progressText);
    byId('productionStationProgress').textContent = this.t('production.sectionProgress', {
      reviewed: stationReviewed,
      total: productionStations.length,
    });
    byId('productionGateProgress').textContent = this.t('production.sectionProgress', {
      reviewed: gateReviewed,
      total: productionGates.length,
    });
    byId('productionResetButton').disabled = validReviewed === 0;
  }

  async loadReview() {
    try {
      const storage = window.miniappsAI?.storage;
      if (!storage) throw new Error('Storage unavailable');
      const raw = await storage.getItem(this.storageKey);
      if (!raw) {
        byId('productionSaveStatus').textContent = this.t('production.saveStatus.ready');
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed?.version !== 1 || !Array.isArray(parsed.reviewed)) throw new Error('Invalid review');
      const validIds = new Set(this.allItems.map((item) => item.id));
      parsed.reviewed.forEach((id) => {
        if (validIds.has(id)) this.reviewed.add(id);
      });
      byId('productionSaveStatus').textContent = this.t('production.saveStatus.loaded');
    } catch {
      this.reviewed.clear();
      byId('productionSaveStatus').textContent = this.t('production.saveStatus.sessionOnly');
      this.toast(this.t('production.loadError'), 'error');
    }
  }

  persistReview() {
    const sequence = ++this.saveSequence;
    this.saveQueue = this.saveQueue.then(() => this.writeReview(sequence));
    return this.saveQueue;
  }

  async writeReview(sequence) {
    if (sequence !== this.saveSequence) return;
    byId('productionSaveStatus').textContent = this.t('production.saveStatus.saving');
    let saved = false;
    try {
      const storage = window.miniappsAI?.storage;
      if (!storage) throw new Error('Storage unavailable');
      await storage.setItem(this.storageKey, JSON.stringify({
        version: 1,
        reviewed: Array.from(this.reviewed),
        updatedAt: new Date().toISOString(),
      }));
      saved = true;
    } catch {
      saved = false;
    }
    if (sequence !== this.saveSequence) return;
    byId('productionSaveStatus').textContent = this.t(saved ? 'production.saveStatus.saved' : 'production.saveStatus.error');
    if (!saved) this.toast(this.t('production.saveError'), 'error');
  }

  async clearStoredReview() {
    const sequence = ++this.saveSequence;
    this.reviewed.clear();
    this.renderChecklist('stations');
    this.renderChecklist('gates');
    this.updateProgress();
    byId('productionSaveStatus').textContent = this.t('production.saveStatus.saving');
    const operation = this.saveQueue.catch(() => {}).then(async () => {
      try {
        const storage = window.miniappsAI?.storage;
        if (!storage) throw new Error('Storage unavailable');
        await storage.removeItem(this.storageKey);
        if (sequence === this.saveSequence) {
          byId('productionSaveStatus').textContent = this.t('production.saveStatus.ready');
        }
        return true;
      } catch {
        if (sequence === this.saveSequence) {
          byId('productionSaveStatus').textContent = this.t('production.saveStatus.error');
        }
        this.toast(this.t('production.resetError'), 'error');
        return false;
      }
    });
    this.saveQueue = operation.then(() => {});
    return operation;
  }

  async confirmReset() {
    const accepted = await this.confirm({
      title: this.t('production.resetTitle'),
      message: this.t('production.resetMessage'),
      confirmLabel: this.t('production.resetAction'),
    });
    if (!accepted) return;
    if (await this.clearStoredReview()) this.toast(this.t('production.resetDone'));
  }

  exportReview() {
    try {
      const checklist = this.allItems.map((item) => ({
        id: item.id,
        code: item.code,
        documentation_reviewed: this.reviewed.has(item.id),
        physical_status: 'UNVALIDATED',
        test_executed: false,
      }));
      const payload = {
        schema: 'biobridge.production-review.v1',
        exported_at: new Date().toISOString(),
        source: this.t('production.exportSource'),
        document_status: 'UNVALIDATED_DESIGN_REVIEW',
        simulation_only: true,
        hardware_authorized: false,
        command_authorized: false,
        release_authorized: false,
        physical_measurements: false,
        rld_calibration_status: 'UNVALIDATED',
        bom_status: 'UNVALIDATED',
        findings: productionFindings.map((finding) => ({
          id: finding.id,
          severity: finding.severity,
          status: 'OPEN',
        })),
        checklist,
        note: this.t('production.exportNote'),
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `biobridge-production-review-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.toast(this.t('production.exportDone'));
    } catch {
      this.toast(this.t('production.exportError'), 'error');
    }
  }
}
