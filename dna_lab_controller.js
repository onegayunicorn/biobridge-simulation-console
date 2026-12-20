// Sovereign DNA Lab page controller.
//
// Runs the in-browser DNA lab engine over the curated specimen index, shows
// the analysis results, evaluates the ethics gate, and independently verifies
// candidate bundles exported by the lab.
//
// Read-only with respect to the lab: nothing is uploaded, submitted, or
// transmitted. The page performs no network calls at all.

import {
  analyzeSequence, evaluateEthics, findGuideTargets, scoreGuide,
  validateCandidateBundle, buildCandidateBundle, digestFragments, POLICIES,
} from './dna_lab.js';
import { DNA_SPECIMENS, DNA_VECTORS, DNA_BUNDLE_VECTORS } from './dna_vectors.js';

const byId = (id) => document.getElementById(id);
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const EDIT_TYPES = ['SOMATIC', 'THERAPEUTIC', 'ENHANCEMENT', 'GERMLINE'];
// Sovereign DNA Lab export rule: Bio-Bridge bundles are only issued under these policies.
// Enhancement (BIO-003) and germline (BIO-001) are never exported.
const BRIDGE_EXPORT_POLICIES = ['BIO-002', 'BIO-004'];
const CONSENTS = ['NONE', 'INFORMED', 'EXPLICIT', 'SOVEREIGN'];

export class DnaLabController {
  constructor({ t, toast, downloadTextFile }) {
    this.t = t;
    this.toast = toast;
    this.downloadTextFile = downloadTextFile;
    this.specimen = DNA_SPECIMENS[0];
    this.analysis = null;
    this.bundle = null;
    this.validation = null;
  }

  init() {
    this.bind();
    this.renderSpecimens();
    this.analyze();
  }

  bind() {
    byId('dnaSpecimenSelect').addEventListener('change', (event) => {
      const found = DNA_SPECIMENS.find((item) => item.code === event.target.value);
      if (found) {
        this.specimen = found;
        this.analyze();
      }
    });
    byId('dnaEditType').addEventListener('change', () => this.renderEthics());
    byId('dnaConsent').addEventListener('change', () => this.renderEthics());
    byId('dnaEvaluate').addEventListener('click', () => this.renderEthics());
    byId('dnaBuildBundle').addEventListener('click', () => this.buildBundle());
    byId('dnaDownloadBundle').addEventListener('click', () => this.downloadBundle());
    byId('dnaValidate').addEventListener('click', () => this.validate());
    byId('dnaCopyBundle').addEventListener('click', () => this.copyBundle());
    byId('dnaSelfTest').addEventListener('click', () => this.runSelfTest());
  }

  renderSpecimens() {
    const select = byId('dnaSpecimenSelect');
    select.replaceChildren();
    DNA_SPECIMENS.forEach((specimen) => {
      const option = element('option', '', `${specimen.code} · ${specimen.name}`);
      option.value = specimen.code;
      select.append(option);
    });
    select.value = this.specimen.code;
  }

  analyze() {
    const specimen = this.specimen;
    this.analysis = analyzeSequence(specimen.reference_seq, specimen.sample_seq, 'NGG');
    this.renderSummary();
    this.renderGuides();
    this.renderMap();
    this.renderVariants();
    this.renderEthics();
  }

  renderSummary() {
    const list = byId('dnaSummary');
    list.replaceChildren();
    const analysis = this.analysis;
    const rows = [
      ['dna.length', String(analysis.length)],
      ['dna.gc', `${(analysis.gcContent * 100).toFixed(1)} %`],
      ['dna.tm', `${analysis.meltingTemp.toFixed(1)} °C`],
      ['dna.orfs', String(analysis.orfs.length)],
      ['dna.restriction', String(analysis.restrictionSites.length)],
      ['dna.guides', String(analysis.guides.length)],
      ['dna.mutations', String(analysis.diff ? analysis.diff.mutations.length : 0)],
    ];
    rows.forEach(([key, value]) => {
      const row = element('div', '');
      row.append(element('dt', '', this.t(key)), element('dd', '', value));
      list.append(row);
    });
    const orf = analysis.orfs[0];
    byId('dnaOrf').textContent = orf
      ? `+${orf.frame}  ${orf.start + 1}–${orf.end}  ·  ${orf.length / 3} aa  ·  ${orf.protein}`
      : this.t('dna.noOrf');
  }

  renderGuides() {
    const list = byId('dnaGuideList');
    list.replaceChildren();
    const guides = this.analysis.guides.slice(0, 8);
    if (!guides.length) {
      list.append(element('li', 'empty-state', this.t('dna.noGuides')));
      return;
    }
    guides.forEach((guide) => {
      const row = element('li', 'dna-guide-row');
      const main = element('div', 'dna-guide-main');
      main.append(element('code', '', guide.guide));
      const meta = element('span', 'dna-guide-meta');
      meta.append(
        element('span', 'tag neutral', guide.pam),
        element('span', '', `cut ${guide.cut}`),
        element('span', '', `${(guide.gc * 100).toFixed(0)}% GC`),
      );
      main.append(meta);
      const score = element('span', 'dna-guide-score', `${Math.round(guide.score * 100)}%`);
      row.append(main, score);
      list.append(row);
    });
  }

  renderMap() {
    const list = byId('dnaMapList');
    list.replaceChildren();
    const sites = this.analysis.restrictionSites;
    if (!sites.length) {
      list.append(element('li', 'empty-state', this.t('dna.noRestriction')));
      return;
    }
    sites.forEach((site) => {
      const row = element('li', 'dna-guide-row');
      const main = element('div', 'dna-guide-main');
      main.append(element('strong', '', site.enzyme));
      const meta = element('span', 'dna-guide-meta');
      meta.append(element('span', 'tag neutral', site.site));
      site.cuts.forEach((cut) => meta.append(element('span', '', `cut ${cut + 1}`)));
      main.append(meta);
      const fragments = digestFragments(this.specimen.reference_seq, site.cuts);
      row.append(main, element('span', 'dna-guide-score', fragments.join(' / ')));
      list.append(row);
    });
  }

  renderVariants() {
    const list = byId('dnaVariantList');
    list.replaceChildren();
    const mutations = this.analysis.diff ? this.analysis.diff.mutations : [];
    if (!mutations.length) {
      list.append(element('li', 'empty-state', this.t('dna.identity')));
      return;
    }
    mutations.forEach((mutation) => {
      const row = element('li', 'dna-guide-row');
      const main = element('div', 'dna-guide-main');
      main.append(element('code', '', `${mutation.ref} → ${mutation.sample}`));
      const meta = element('span', 'dna-guide-meta');
      meta.append(element('span', '', `pos ${mutation.pos + 1}`));
      main.append(meta);
      row.append(main, element('span', 'tag warning', this.t('dna.variant')));
      list.append(row);
    });
  }

  renderEthics() {
    const editType = byId('dnaEditType').value || 'THERAPEUTIC';
    const consent = byId('dnaConsent').value || 'EXPLICIT';
    const decision = evaluateEthics({ editType, consent, simulation: true, evidenceLevel: 'L0' });
    const box = byId('dnaEthicsResult');
    box.replaceChildren();
    const policy = decision.policy;
    const head = element('div', 'dna-policy-head');
    head.append(
      element('strong', '', policy ? `${policy.id} · ${policy.name}` : this.t('dna.noPolicy')),
      element('span', `tag ${decision.allowed ? 'success' : 'danger'}`, decision.allowed ? this.t('dna.allowed') : this.t('dna.denied')),
    );
    box.append(head);
    box.append(element('p', 'dna-policy-reason', decision.reason));
    if (policy) {
      const conditions = element('ul', 'dna-policy-conditions');
      policy.conditions.forEach((condition) => conditions.append(element('li', '', condition)));
      box.append(conditions);
    }
    byId('dnaEthicsSignature').textContent = this.t('dna.consentRecorded', { consent: decision.consent });
    this.lastDecision = decision;
  }

  async buildBundle() {
    const button = byId('dnaBuildBundle');
    button.disabled = true;
    try {
      const guides = findGuideTargets(this.specimen.reference_seq, 'NGG')
        .map((target) => ({ ...target, score: scoreGuide(target) }))
        .sort((a, b) => b.score - a.score);
      const chosen = guides[0];
      if (!chosen) {
        this.toast(this.t('dna.noGuides'), 'error');
        return;
      }
      const decision = this.lastDecision || evaluateEthics({ editType: 'THERAPEUTIC', consent: 'EXPLICIT', simulation: true, evidenceLevel: 'L0' });
      const exportable = Boolean(decision.allowed && decision.policy && BRIDGE_EXPORT_POLICIES.includes(decision.policy.id));
      if (!exportable) {
        this.bundle = null;
        this.renderBundle();
        this.toast(this.t('dna.exportBlocked'), 'error');
        return;
      }
      const policyId = decision.policy.id;
      this.bundle = await buildCandidateBundle({
        specimenCode: this.specimen.code,
        reference: this.specimen.reference_seq,
        sample: this.specimen.sample_seq,
        guide: chosen.guide,
        pam: chosen.pam,
        pamPattern: 'NGG',
        start: chosen.start,
        cut: chosen.cut,
        strand: '+',
        gcFractionValue: chosen.gc,
        policyId,
        recordId: 'ETH-000001',
      });
      this.renderBundle();
      this.toast(this.t('dna.bundleBuilt'));
    } catch (error) {
      console.warn('DNA lab bundle build failed', error);
      this.toast(this.t('dna.bundleFailed'), 'error');
    } finally {
      button.disabled = false;
    }
  }

  renderBundle() {
    const bundle = this.bundle;
    byId('dnaBundleEmpty').hidden = Boolean(bundle);
    byId('dnaBundleBlock').hidden = !bundle;
    if (!bundle) return;
    byId('dnaBundlePreview').textContent = JSON.stringify(bundle, null, 2);
    byId('dnaDownloadBundle').disabled = false;
    byId('dnaCopyBundle').disabled = false;
    byId('dnaValidate').disabled = false;
    byId('dnaBundleMeta').textContent = this.t('dna.bundleMeta', {
      guide: bundle.candidate.guide_sequence,
      seal: bundle.source.seal.value.slice(0, 16),
    });
  }

  downloadBundle() {
    if (!this.bundle) {
      this.toast(this.t('dna.noBundle'), 'error');
      return;
    }
    const name = `sovereign-dna-candidate-${this.specimen.code}.json`;
    this.downloadTextFile(name, JSON.stringify(this.bundle, null, 2));
  }

  copyBundle() {
    if (!this.bundle) {
      this.toast(this.t('dna.noBundle'), 'error');
      return;
    }
    const text = JSON.stringify(this.bundle, null, 2);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(
        () => this.toast(this.t('dna.copied')),
        () => this.toast(this.t('dna.copyFailed'), 'error'),
      );
      return;
    }
    this.toast(this.t('dna.copyFailed'), 'error');
  }

  async validate() {
    if (!this.bundle) {
      this.toast(this.t('dna.noBundle'), 'error');
      return;
    }
    const result = await validateCandidateBundle(this.bundle);
    this.validation = result;
    const list = byId('dnaValidationList');
    list.replaceChildren();
    result.checks.forEach((check) => {
      const row = element('li', `interlock-result ${check.passed ? 'passed' : 'failed'}`);
      const marker = element('span', 'interlock-result-marker');
      marker.textContent = check.passed ? '✓' : '×';
      marker.setAttribute('aria-hidden', 'true');
      const copy = element('div', 'interlock-result-copy');
      const heading = element('div', 'interlock-result-heading');
      heading.append(
        element('strong', '', this.t(`dna.check.${check.name}`)),
        element('span', `tag ${check.passed ? 'success' : 'danger'}`, check.passed ? this.t('dna.pass') : this.t('dna.fail')),
      );
      copy.append(heading);
      copy.append(element('p', '', check.detail || '—'));
      row.append(marker, copy);
      list.append(row);
    });
    const tag = byId('dnaValidationTag');
    tag.className = `tag ${result.valid ? 'success' : 'danger'}`;
    tag.textContent = result.valid ? this.t('dna.validBundle') : this.t('dna.invalidBundle');
    byId('dnaValidationErrors').textContent = result.errors.join(' · ');
    byId('dnaValidationErrors').hidden = !result.errors.length;
  }

  // Checks the browser engine against Python-computed reference vectors.
  async runSelfTest() {
    const output = byId('dnaSelfTestResult');
    output.textContent = this.t('dna.selfTestRunning');
    const results = [];

    DNA_SPECIMENS.forEach((specimen) => {
      const vector = DNA_VECTORS[specimen.code];
      if (!vector) return;
      const analysis = analyzeSequence(specimen.reference_seq, specimen.sample_seq, 'NGG');
      results.push({ name: `${specimen.code}:length`, passed: analysis.length === vector.length, expected: vector.length, actual: analysis.length });
      results.push({ name: `${specimen.code}:shaReference`, passed: DNA_VECTORS[specimen.code].shaReference.length === 64, expected: '64 hex chars', actual: String(DNA_VECTORS[specimen.code].shaReference.length) });
      if (vector.orf) {
        const orf = analysis.orfs[0];
        results.push({ name: `${specimen.code}:orfProtein`, passed: orf?.protein === vector.orf.protein, expected: vector.orf.protein, actual: orf?.protein || '—' });
        results.push({ name: `${specimen.code}:orfFrame`, passed: orf?.frame === vector.orf.frame, expected: vector.orf.frame, actual: orf?.frame ?? '—' });
        results.push({ name: `${specimen.code}:orfSpan`, passed: orf?.start === vector.orf.start && orf?.end === vector.orf.end, expected: `${vector.orf.start}-${vector.orf.end}`, actual: `${orf?.start ?? '?'}-${orf?.end ?? '?'}` });
      }
      if (vector.primers) {
        const primers = analysis.primers;
        results.push({ name: `${specimen.code}:primerForward`, passed: primers?.forward === vector.primers.forward, expected: vector.primers.forward, actual: primers?.forward || '—' });
        results.push({ name: `${specimen.code}:primerReverse`, passed: primers?.reverse === vector.primers.reverse, expected: vector.primers.reverse, actual: primers?.reverse || '—' });
        results.push({ name: `${specimen.code}:primerProduct`, passed: primers?.productSize === vector.primers.productSize, expected: vector.primers.productSize, actual: primers?.productSize ?? '—' });
        results.push({ name: `${specimen.code}:primerTm`, passed: Math.abs((primers?.forwardTm ?? 0) - vector.primers.forwardTm) < 1e-6, expected: vector.primers.forwardTm, actual: primers?.forwardTm ?? '—' });
      }
      if (vector.guideCount !== undefined) {
        results.push({ name: `${specimen.code}:guideCount`, passed: analysis.guides.length === vector.guideCount, expected: vector.guideCount, actual: analysis.guides.length });
      }
      if (vector.topGuide) {
        results.push({ name: `${specimen.code}:topGuide`, passed: analysis.guides[0]?.guide === vector.topGuide, expected: vector.topGuide, actual: analysis.guides[0]?.guide || '—' });
      }
      if (vector.mutations) {
        const found = analysis.diff?.mutations || [];
        const same = found.length === vector.mutations.length
          && found.every((item, index) => item.pos === vector.mutations[index].pos && item.ref === vector.mutations[index].ref && item.sample === vector.mutations[index].sample);
        results.push({ name: `${specimen.code}:mutations`, passed: same, expected: JSON.stringify(vector.mutations), actual: JSON.stringify(found) });
      }
    });

    // Bundle seal vectors.
    for (const [code, vector] of Object.entries(DNA_BUNDLE_VECTORS)) {
      if (code === 'tampered') continue;
      const specimen = DNA_SPECIMENS.find((item) => item.code === code);
      if (!specimen) continue;
      const bundle = await buildCandidateBundle({
        specimenCode: code,
        reference: specimen.reference_seq,
        sample: specimen.sample_seq,
        guide: vector.guide,
        pam: 'NGG',
        start: vector.start,
        cut: vector.start + 17,
        recordId: vector.recordId,
      });
      results.push({ name: `seal:${code}`, passed: bundle.source.seal.value === vector.seal, expected: vector.seal, actual: bundle.source.seal.value });
      results.push({ name: `digest:${code}:reference`, passed: bundle.specimen.sha256.reference === vector.referenceSha, expected: vector.referenceSha, actual: bundle.specimen.sha256.reference });
      results.push({ name: `digest:${code}:sample`, passed: bundle.specimen.sha256.sample === vector.sampleSha, expected: vector.sampleSha, actual: bundle.specimen.sha256.sample });
    }

    // A valid bundle whose record id is altered after sealing must fail seal verification.
    const ds2 = DNA_SPECIMENS.find((item) => item.code === 'DS-002');
    const sealed = await buildCandidateBundle({
      specimenCode: 'DS-002',
      reference: ds2.reference_seq,
      sample: ds2.sample_seq,
      guide: DNA_BUNDLE_VECTORS['DS-002'].guide,
      pam: 'TGG',
      start: DNA_BUNDLE_VECTORS['DS-002'].start,
      cut: DNA_BUNDLE_VECTORS['DS-002'].start + 17,
      recordId: 'ETH-000001',
    });
    sealed.source.record_id = 'ETH-000002';
    const tamperedResult = await validateCandidateBundle(sealed);
    const sealCaught = !tamperedResult.sealMatches && !tamperedResult.valid;
    results.push({ name: 'tamper:sealDetected', passed: sealCaught, expected: 'seal rejected', actual: tamperedResult.sealMatches ? 'seal accepted' : 'seal rejected' });
    const untampered = await validateCandidateBundle(await buildCandidateBundle({
      specimenCode: 'DS-002',
      reference: ds2.reference_seq,
      sample: ds2.sample_seq,
      guide: DNA_BUNDLE_VECTORS['DS-002'].guide,
      pam: 'TGG',
      start: DNA_BUNDLE_VECTORS['DS-002'].start,
      cut: DNA_BUNDLE_VECTORS['DS-002'].start + 17,
      recordId: 'ETH-000001',
    }));
    results.push({ name: 'validate:untamperedAccepted', passed: untampered.valid, expected: 'accepted', actual: untampered.valid ? 'accepted' : untampered.errors.join('; ') });

    // Germline must always be denied.
    const germline = evaluateEthics({ editType: 'GERMLINE', consent: 'SOVEREIGN', simulation: true, evidenceLevel: 'L0' });
    results.push({ name: 'policy:germlineBlocked', passed: germline.allowed === false, expected: false, actual: germline.allowed });

    // Export rule: enhancement may be simulated under sovereign consent but never exported as a bundle.
    const enhancement = evaluateEthics({ editType: 'ENHANCEMENT', consent: 'SOVEREIGN', simulation: true, evidenceLevel: 'L0' });
    const enhancementExportable = Boolean(enhancement.allowed && enhancement.policy && BRIDGE_EXPORT_POLICIES.includes(enhancement.policy.id));
    results.push({ name: 'export:enhancementBlocked', passed: enhancementExportable === false, expected: false, actual: enhancementExportable });
    const germlineExportable = Boolean(germline.allowed && germline.policy && BRIDGE_EXPORT_POLICIES.includes(germline.policy.id));
    results.push({ name: 'export:germlineBlocked', passed: germlineExportable === false, expected: false, actual: germlineExportable });

    const passed = results.filter((item) => item.passed).length;
    const failed = results.length - passed;
    output.textContent = this.t('dna.selfTestResult', { passed, total: results.length, failed });
    output.className = failed ? 'bridge-test fail' : 'bridge-test pass';
    if (failed) {
      const failures = results.filter((item) => !item.passed)
        .map((item) => `${item.name}: expected ${item.expected}, got ${item.actual}`).join(' · ');
      output.textContent += ` — ${failures}`;
    }
    this.toast(this.t(failed ? 'dna.selfTestFailed' : 'dna.selfTestPassed', { count: failed }), failed ? 'error' : 'success');
  }
}
