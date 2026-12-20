import { architectureModules, drivers, documents } from './content.js';
import { LabController } from './lab.js';
import { ProtocolController } from './protocol.js';
import { ProductionReviewController } from './production.js';
import { InterlockController } from './interlocks.js';
import { SubmissionReviewController } from './submission.js';
import { KernelController } from './kernel.js';
import { RepoBridgeController } from './repos.js';
import { DeployController } from './deploy.js';
import { VerificationController } from './verify_controller.js';
import { DnaLabController } from './dna_lab_controller.js';
import { initPwa } from './pwa.js';
import { scaffoldFiles } from './scaffold.js';

const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const byId = (id) => document.getElementById(id);
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
};
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

let toastTimer;
function toast(message, type = 'success') {
  const node = byId('toast');
  window.clearTimeout(toastTimer);
  node.textContent = message;
  node.className = `toast${type === 'error' ? ' error' : ''}`;
  node.hidden = false;
  toastTimer = window.setTimeout(() => { node.hidden = true; }, 3600);
}

function confirmAction({ title, message, confirmLabel }) {
  const dialog = byId('confirmDialog');
  byId('confirmTitle').textContent = title;
  byId('confirmMessage').textContent = message;
  byId('confirmAccept').textContent = confirmLabel;
  if (typeof dialog.showModal === 'function') {
    dialog.showModal();
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true });
    });
  }
  return Promise.resolve(window.confirm(`${title}\n\n${message}`));
}

const lab = new LabController({ t, toast, confirm: confirmAction });
const protocol = new ProtocolController({ t, toast });
const production = new ProductionReviewController({ t, toast, confirm: confirmAction });
const interlocks = new InterlockController({ t, toast, copyText, downloadTextFile });
const submission = new SubmissionReviewController({ t, toast, confirm: confirmAction, downloadTextFile });
const kernel = new KernelController({ t, toast, downloadTextFile });
const repoBridge = new RepoBridgeController({ t, toast, copyText, downloadTextFile, kernel });
const deploy = new DeployController({ t, toast });
const verify = new VerificationController({ t, toast, downloadTextFile });
const dnaLab = new DnaLabController({ t, toast, downloadTextFile });
let selectedDriver = drivers[0].id;
let activeView = 'architecture';
let activeDocumentText = '';

function switchView(view, focus = false) {
  if (!byId(`view-${view}`)) return;
  if (activeView === 'lab' && view !== 'lab' && lab.state.running) {
    toast(t('lab.runContinues'));
  }
  if (activeView === 'kernel' && view !== 'kernel' && kernel.state.running) {
    kernel.stop('leave');
    toast(t('kernel.toast.stopped'));
  }
  activeView = view;
  document.querySelectorAll('.view').forEach((section) => {
    const active = section.id === `view-${view}`;
    section.hidden = !active;
    section.classList.toggle('active', active);
  });
  document.querySelectorAll('.nav-item').forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (view === 'governance') lab.updateConsentUI();
  if (view === 'lab') lab.handleViewEnter();
  if (view === 'protocol') protocol.handleViewEnter();
  if (view === 'repos') repoBridge.refresh();
  if (view === 'deploy') deploy.refresh();
  if (view === 'verify') verify.run();
  if (focus) {
    byId('mainContent').focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function renderInspector(moduleId) {
  const module = architectureModules[moduleId];
  if (!module) return;
  byId('inspectorEyebrow').textContent = t(module.eyebrow);
  byId('inspectorTitle').textContent = t(module.title);
  byId('inspectorDescription').textContent = t(module.description);
  byId('inspectorTag').textContent = t(module.tag);
  byId('inspectorFooter').textContent = t(module.footer);
  const list = byId('inspectorList');
  list.replaceChildren();
  module.points.forEach((key) => list.append(element('li', '', t(key))));
  document.querySelectorAll('[data-inspect]').forEach((button) => {
    button.classList.toggle('selected', button.dataset.inspect === moduleId);
  });
}

function renderDriverGrid() {
  const query = byId('driverSearch').value.trim().toLocaleLowerCase();
  const filter = byId('driverFilter').value;
  const grid = byId('driverGrid');
  grid.replaceChildren();
  const filtered = drivers.filter((driver) => {
    const categoryMatch = filter === 'all' || driver.category === filter;
    const haystack = `${driver.name} ${driver.path} ${t(driver.summaryKey)}`.toLocaleLowerCase();
    return categoryMatch && (!query || haystack.includes(query));
  });
  byId('driverCount').textContent = t('drivers.count', { count: filtered.length, total: drivers.length });
  byId('driverEmpty').hidden = filtered.length > 0;
  grid.hidden = filtered.length === 0;

  filtered.forEach((driver) => {
    const button = element('button', `driver-card${driver.id === selectedDriver ? ' selected' : ''}`);
    button.type = 'button';
    button.dataset.driver = driver.id;
    button.setAttribute('aria-pressed', String(driver.id === selectedDriver));
    const top = element('div', 'driver-card-top');
    const nodeIcon = element('span', 'node-icon');
    nodeIcon.append(icon(driver.icon));
    top.append(nodeIcon, element('span', 'tag neutral', t(`category.${driver.category}`)));
    button.append(top, element('h3', '', driver.name), element('p', '', t(driver.summaryKey)));
    const footer = element('div', 'driver-card-footer');
    footer.append(element('span', '', driver.path), element('span', '', 'PY'));
    button.append(footer);
    button.addEventListener('click', () => selectDriver(driver.id));
    grid.append(button);
  });
}

function selectDriver(driverId) {
  const driver = drivers.find((item) => item.id === driverId);
  if (!driver) return;
  selectedDriver = driverId;
  byId('driverDetailEyebrow').textContent = `${t(`category.${driver.category}`)} · ${driver.path}`;
  byId('driverDetailTitle').textContent = driver.name;
  byId('driverDetailDescription').textContent = t(driver.summaryKey);
  byId('driverCode').textContent = driver.code;
  byId('driverSafety').textContent = t(driver.safetyKey);
  const methods = byId('driverMethods');
  methods.replaceChildren();
  driver.methods.forEach((method) => methods.append(element('li', '', method)));
  document.querySelectorAll('[data-driver]').forEach((button) => {
    const selected = button.dataset.driver === driverId;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}

async function copyText(text, successMessage, errorMessage) {
  try {
    await navigator.clipboard.writeText(text);
    toast(successMessage);
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.append(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      if (!copied) throw new Error('Copy failed');
      toast(successMessage);
    } catch {
      toast(errorMessage, 'error');
    }
  }
}

function copySelectedDriver() {
  const driver = drivers.find((item) => item.id === selectedDriver);
  if (driver) copyText(driver.code, t('drivers.copied'), t('drivers.copyError'));
}

function downloadTextFile(name, content) {
  try {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(t('scaffold.downloaded', { name }));
  } catch {
    toast(t('scaffold.downloadError'), 'error');
  }
}

function renderScaffold(body, defaultFile = 'tree') {
  const picker = element('div', 'scaffold-picker');
  const label = element('label', '', t('scaffold.fileLabel'));
  label.htmlFor = 'scaffoldFileSelect';
  const select = element('select');
  select.id = 'scaffoldFileSelect';
  if (!scaffoldFiles[defaultFile]) defaultFile = 'tree';
  Object.entries(scaffoldFiles).forEach(([key, file]) => {
    const option = element('option', '', file.name);
    option.value = key;
    select.append(option);
  });
  select.value = defaultFile;
  picker.append(label, select);
  const pre = element('pre', 'scaffold-code');
  const code = element('code');
  pre.append(code);
  const actions = element('div', 'scaffold-actions');
  const copy = element('button', 'button secondary small', t('scaffold.copyFile'));
  copy.type = 'button';
  const download = element('button', 'button primary small', t('scaffold.downloadFile'));
  download.type = 'button';
  actions.append(copy, download);
  body.append(picker, pre, actions);
  const showFile = () => {
    const file = scaffoldFiles[select.value] || scaffoldFiles.tree;
    code.textContent = file.content;
    copy.onclick = () => copyText(file.content, t('scaffold.copied'), t('scaffold.copyError'));
    download.onclick = () => downloadTextFile(file.name, file.content);
  };
  select.addEventListener('change', showFile);
  showFile();
}

function renderDocument(documentId) {
  const documentData = documents[documentId];
  if (!documentData) return;
  byId('docEyebrow').textContent = t(documentData.eyebrow);
  byId('docTitle').textContent = t(documentData.title);
  const body = byId('docBody');
  body.replaceChildren();
  documentData.blocks.forEach((block) => {
    let node;
    if (block.type === 'p') node = element('p', '', t(block.key));
    if (block.type === 'h3') node = element('h3', '', t(block.key));
    if (block.type === 'callout') node = element('p', 'doc-callout', t(block.key));
    if (block.type === 'code') node = element('pre', '', block.code);
    if (block.type === 'ul' || block.type === 'ol') {
      node = element(block.type);
      block.items.forEach((key) => node.append(element('li', '', t(key))));
    }
    if (node) body.append(node);
  });
  if (documentId === 'scaffold' || documentId === 'esp32') renderScaffold(body, documentId === 'esp32' ? 'esp32' : 'tree');
  activeDocumentText = `${t(documentData.title)}\n\n${body.innerText}`;
  document.querySelectorAll('[data-doc]').forEach((button) => {
    const active = button.dataset.doc === documentId;
    button.classList.toggle('active', active);
    button.setAttribute('aria-current', active ? 'true' : 'false');
  });
}

function bindNavigation() {
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => switchView(button.dataset.view, true));
  });
  document.querySelectorAll('[data-inspect]').forEach((button) => {
    button.addEventListener('click', () => renderInspector(button.dataset.inspect));
  });
  document.querySelectorAll('[data-action="open-lab"]').forEach((button) => {
    button.addEventListener('click', () => switchView('lab', true));
  });
  document.querySelectorAll('[data-action="open-governance"]').forEach((button) => {
    button.addEventListener('click', () => switchView('governance', true));
  });
  document.querySelectorAll('[data-action="review-consent"]').forEach((button) => {
    button.addEventListener('click', () => {
      switchView('lab', true);
      lab.focusConsent();
    });
  });
  document.querySelectorAll('[data-action="test-safety"]').forEach((button) => {
    button.addEventListener('click', () => {
      switchView('lab', true);
      lab.trySafety();
    });
  });
  document.querySelectorAll('[data-doc]').forEach((button) => {
    button.addEventListener('click', () => renderDocument(button.dataset.doc));
  });
}

async function init() {
  try {
    bindNavigation();
    renderInspector('manager');
    renderDriverGrid();
    selectDriver(selectedDriver);
    renderDocument('overview');
    byId('driverSearch').addEventListener('input', renderDriverGrid);
    byId('driverFilter').addEventListener('change', renderDriverGrid);
    byId('copyDriverButton').addEventListener('click', copySelectedDriver);
    byId('copyDocumentButton').addEventListener('click', () => copyText(activeDocumentText, t('docs.copied'), t('docs.copyError')));
    byId('deleteDataButton').addEventListener('click', async () => {
      const deleted = await lab.deleteAllData();
      if (deleted === null) return;
      const reviewDeleted = await production.clearStoredReview();
      const submissionDeleted = await submission.clearStoredReview();
      const complete = deleted && reviewDeleted && submissionDeleted;
      toast(t(complete ? 'governance.dataDeleted' : 'governance.dataDeleteError'), complete ? 'success' : 'error');
    });
    byId('confirmCancel').addEventListener('click', () => { byId('confirmDialog').returnValue = 'cancel'; });
    await lab.init();
    protocol.init();
    await production.init();
    interlocks.init();
    await kernel.init();
    repoBridge.init();
    deploy.init();
    verify.init();
    dnaLab.init();
    import('./verify.js').then(({ runVerification }) => {
      const r = runVerification();
      console.log('VERIFY_SUMMARY', JSON.stringify(r.summary), JSON.stringify(r.results.filter((x) => !x.passed).map((x) => x.name)));
    }).catch((e) => console.warn('VERIFY_ERROR', e));
    initPwa({ t, toast });
    kernel.onWindow = () => repoBridge.refresh();
    await submission.init();
    switchView('architecture');
  } catch (error) {
    console.error('BioBridge initialization failed', error);
    toast(t('common.initError'), 'error');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  void init();
}
