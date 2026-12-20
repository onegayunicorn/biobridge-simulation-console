// Sovereign DNA Lab engine — an independent port of the algorithms served by
// https://dna-sovereign-lab.lovable.app
//
// Every routine here was recovered from the lab's own published bundle and
// re-derived independently in Python. The port reproduces the lab's published
// outputs exactly for the curated specimens (see dna_vectors.js):
//
//   DS-001  ORF +1 1-75, 24 aa, MALTEGLPESGLTGSGLAGMTLAE
//           HaeIII cuts 5 and 68 -> fragments 4 / 63 / 8 bp
//           primers CCTTGACCGAAGGCTTAC / ATTCGGCCAAGGTCATTC
//           Tm 50.3 / 48.0 C, product 69 bp, 6 NGG guides
//
// This is a computational mirror. It performs no biological execution, holds
// no sample data, and asserts nothing about a living system.

import { sha256Hex } from './telemetry_crypto.js';

const encoder = new TextEncoder();

// ---------- Sequence primitives ----------

export const COMPLEMENT = { A: 'T', T: 'A', C: 'G', G: 'C', N: 'N' };

const CODON_TABLE = {
  TTT: 'F', TTC: 'F', TTA: 'L', TTG: 'L', CTT: 'L', CTC: 'L', CTA: 'L', CTG: 'L',
  ATT: 'I', ATC: 'I', ATA: 'I', ATG: 'M', GTT: 'V', GTC: 'V', GTA: 'V', GTG: 'V',
  TCT: 'S', TCC: 'S', TCA: 'S', TCG: 'S', CCT: 'P', CCC: 'P', CCA: 'P', CCG: 'P',
  ACT: 'T', ACC: 'T', ACA: 'T', ACG: 'T', GCT: 'A', GCC: 'A', GCA: 'A', GCG: 'A',
  TAT: 'Y', TAC: 'Y', TAA: '*', TAG: '*', CAT: 'H', CAC: 'H', CAA: 'Q', CAG: 'Q',
  AAT: 'N', AAC: 'N', AAA: 'K', AAG: 'K', GAT: 'D', GAC: 'D', GAA: 'E', GAG: 'E',
  TGT: 'C', TGC: 'C', TGA: '*', TGG: 'W', CGT: 'R', CGC: 'R', CGA: 'R', CGG: 'R',
  AGT: 'S', AGC: 'S', AGA: 'R', AGG: 'R', GGT: 'G', GGC: 'G', GGA: 'G', GGG: 'G',
};

const STOP_CODONS = new Set(['TAA', 'TAG', 'TGA']);

// Restriction enzymes and their cut offsets, as published by the lab.
export const ENZYMES = [
  { name: 'EcoRI', site: 'GAATTC', cutOffset: 1 },
  { name: 'BamHI', site: 'GGATCC', cutOffset: 1 },
  { name: 'HindIII', site: 'AAGCTT', cutOffset: 5 },
  { name: 'NotI', site: 'GCGGCCGC', cutOffset: 2 },
  { name: 'XhoI', site: 'CTCGAG', cutOffset: 1 },
  { name: 'PstI', site: 'CTGCAG', cutOffset: 5 },
  { name: 'SmaI', site: 'CCCGGG', cutOffset: 3 },
  { name: 'TaqI', site: 'TCGA', cutOffset: 1 },
  { name: 'AluI', site: 'AGCT', cutOffset: 2 },
  { name: 'HaeIII', site: 'GGCC', cutOffset: 2 },
];

// The lab's exported policy set. `allowed: false` is unconditional.
export const POLICIES = [
  {
    id: 'BIO-001', name: 'Germline Edit Prohibition', editType: 'GERMLINE',
    consentRequired: 'NONE', allowed: false,
    description: 'Germline (heritable) edits are prohibited under Sovereign Bioethics.',
    conditions: ['Irreversible', 'Affects future generations', 'No consent from descendants'],
  },
  {
    id: 'BIO-002', name: 'Somatic Therapeutic Edit', editType: 'THERAPEUTIC',
    consentRequired: 'EXPLICIT', allowed: true,
    description: 'Somatic therapeutic edits permitted with explicit consent.',
    conditions: ['Medical necessity documented', 'Reversible where possible', 'No off-target enhancement'],
  },
  {
    id: 'BIO-003', name: 'Enhancement Edit Restriction', editType: 'ENHANCEMENT',
    consentRequired: 'SOVEREIGN', allowed: true,
    description: 'Enhancement edits require Sovereign-level operator consent.',
    conditions: ['No coercion', 'Full risk disclosure', 'Revocable', 'Somatic only'],
  },
  {
    id: 'BIO-004', name: 'Research Plane Isolation', editType: 'SOMATIC',
    consentRequired: 'INFORMED', allowed: true,
    description: 'Simulated edits in Research Plane — no physical execution.',
    conditions: ['L0/L1 only', 'No biological effect', 'Purely computational'],
  },
];

export const CONSENT_LEVELS = ['NONE', 'INFORMED', 'EXPLICIT', 'SOVEREIGN'];

// ---------- Core helpers ----------

export function sanitizeSequence(input) {
  return String(input || '').toUpperCase().replace(/[^ACGT]/g, '');
}

export function reverseComplement(sequence) {
  return Array.from(String(sequence || '').toUpperCase()).reverse()
    .map((base) => COMPLEMENT[base] || 'N').join('');
}

export function toRna(sequence) {
  return String(sequence || '').toUpperCase().replace(/T/g, 'U');
}

export function gcFraction(sequence) {
  const text = String(sequence || '').toUpperCase();
  if (!text.length) return 0;
  let count = 0;
  for (const base of text) if (base === 'G' || base === 'C') count += 1;
  return count / text.length;
}

export function meltingTemp(sequence) {
  const text = String(sequence || '').toUpperCase();
  if (!text.length) return 0;
  const { a, t, g, c } = baseCounts(text);
  return text.length < 14 ? 2 * (a + t) + 4 * (g + c) : 64.9 + (41 * (g + c - 16.4)) / text.length;
}

function baseCounts(sequence) {
  const counts = { a: 0, c: 0, g: 0, t: 0 };
  for (const base of sequence) {
    const key = base.toLowerCase();
    if (key in counts) counts[key] += 1;
  }
  return counts;
}

function translateFrame(sequence) {
  let protein = '';
  for (let index = 0; index + 3 <= sequence.length; index += 3) {
    const amino = CODON_TABLE[sequence.slice(index, index + 3)] || '?';
    if (amino === '*') break;
    protein += amino;
  }
  return protein;
}

// ---------- Open reading frames ----------

function findOrfsInFrame(sequence, frameLabel, minAminoAcids) {
  const found = [];
  for (let frame = 0; frame < 3; frame += 1) {
    let cursor = frame;
    while (cursor + 3 <= sequence.length) {
      if (sequence.slice(cursor, cursor + 3) === 'ATG') {
        let scan = cursor + 3;
        let terminated = false;
        while (scan + 3 <= sequence.length) {
          if (STOP_CODONS.has(sequence.slice(scan, scan + 3))) { terminated = true; break; }
          scan += 3;
        }
        const end = terminated ? scan + 3 : sequence.length - ((sequence.length - cursor) % 3);
        const protein = translateFrame(sequence.slice(cursor, end));
        if (protein.length >= minAminoAcids) {
          found.push({ frame: frameLabel[frame], start: cursor, end, length: end - cursor, protein });
          cursor = end;
          continue;
        }
      }
      cursor += 3;
    }
  }
  return found;
}

export function findOpenReadingFrames(sequence, minAminoAcids = 5) {
  const text = String(sequence || '').toUpperCase();
  const forward = findOrfsInFrame(text, [1, 2, 3], minAminoAcids);
  const reverse = findOrfsInFrame(reverseComplement(text), [-1, -2, -3], minAminoAcids);
  return [...forward, ...reverse].sort((a, b) => b.length - a.length);
}

// ---------- Restriction map ----------

export function restrictionMap(sequence) {
  const text = String(sequence || '').toUpperCase();
  const results = [];
  for (const enzyme of ENZYMES) {
    const positions = [];
    let index = text.indexOf(enzyme.site);
    while (index !== -1) {
      positions.push(index);
      index = text.indexOf(enzyme.site, index + 1);
    }
    if (positions.length) {
      results.push({
        enzyme: enzyme.name,
        site: enzyme.site,
        positions,
        cuts: positions.map((position) => position + enzyme.cutOffset),
      });
    }
  }
  return results;
}

export function digestFragments(sequence, cuts) {
  const unique = Array.from(new Set(cuts)).sort((a, b) => a - b);
  const fragments = [];
  let cursor = 0;
  for (const cut of unique) {
    if (cut > cursor && cut < sequence.length) {
      fragments.push(cut - cursor);
      cursor = cut;
    }
  }
  fragments.push(sequence.length - cursor);
  return fragments;
}

// ---------- Primer design ----------

function scorePrimerPair(forward, reverse) {
  const warnings = [];
  const delta = Math.abs(meltingTemp(forward) - meltingTemp(reverse));
  let score = 1;
  if (delta > 3) {
    warnings.push(`Tm mismatch ${delta.toFixed(1)} °C`);
    score -= Math.min(0.4, delta / 20);
  }
  const pairs = [['forward', forward], ['reverse', reverse]];
  for (const [label, primer] of pairs) {
    const gc = gcFraction(primer) * 100;
    if (gc < 40 || gc > 60) {
      warnings.push(`${label} GC ${gc.toFixed(0)}% outside 40–60%`);
      score -= 0.15;
    }
    if (/(A{5,}|T{5,}|G{4,}|C{4,})/.test(primer)) {
      warnings.push(`${label} homopolymer run`);
      score -= 0.15;
    }
    if (primer[primer.length - 1] !== 'G' && primer[primer.length - 1] !== 'C') {
      warnings.push(`${label} lacks 3' GC clamp`);
      score -= 0.1;
    }
  }
  return { score: Math.max(0, Math.min(1, score)), warnings };
}

export function designPrimers(sequence, targetLength = 20) {
  const text = String(sequence || '').toUpperCase();
  if (text.length < targetLength * 2 + 10) return null;
  let best = null;
  const maxLength = Math.min(28, targetLength + 6);
  for (let length = Math.max(18, targetLength - 4); length <= maxLength; length += 1) {
    for (let start = 0; start <= 6; start += 1) {
      for (let tail = 0; tail <= 6; tail += 1) {
        const forward = text.slice(start, start + length);
        const region = text.slice(text.length - tail - length, text.length - tail);
        if (forward.length < length || region.length < length) continue;
        const reverse = reverseComplement(region);
        const { score, warnings } = scorePrimerPair(forward, reverse);
        const candidate = {
          forward,
          reverse,
          forwardTm: meltingTemp(forward),
          reverseTm: meltingTemp(reverse),
          forwardGc: gcFraction(forward),
          reverseGc: gcFraction(reverse),
          productSize: text.length - tail - start,
          tmDelta: Math.abs(meltingTemp(forward) - meltingTemp(reverse)),
          score,
          warnings,
        };
        if (!best || candidate.score > best.score) best = candidate;
      }
    }
  }
  return best;
}

// ---------- CRISPR guide scan ----------

function pamMatches(pattern, observed) {
  if (pattern.length !== observed.length) return false;
  for (let index = 0; index < pattern.length; index += 1) {
    const expected = pattern[index];
    if (expected !== 'N' && expected !== observed[index]) return false;
  }
  return true;
}

export function findGuideTargets(sequence, pamPattern = 'NGG') {
  const text = String(sequence || '').toUpperCase();
  const pattern = String(pamPattern || 'NGG').toUpperCase();
  const targets = [];
  for (let start = 0; start + 20 + pattern.length <= text.length; start += 1) {
    const observed = text.slice(start + 20, start + 20 + pattern.length);
    if (!pamMatches(pattern, observed)) continue;
    const guide = text.slice(start, start + 20);
    targets.push({
      start,
      guide,
      pam: observed,
      strand: '+',
      gc: gcFraction(guide),
      cut: start + 17,
    });
  }
  return targets;
}

export function scoreGuide(target) {
  const gc = target.gc * 100;
  const distance = Math.min(1, Math.abs(gc - 50) / 35);
  const homopolymer = /TTTT/.test(target.guide) ? 0.25 : 0;
  return Math.max(0, Math.min(1, 1 - distance * 0.6 - homopolymer));
}

// ---------- Codon and residue usage ----------

export function codonUsage(sequence) {
  const text = String(sequence || '').toUpperCase();
  const list = [];
  for (let index = 0; index + 3 <= text.length; index += 3) list.push(text.slice(index, index + 3));
  const total = list.length || 1;
  const counts = new Map();
  list.forEach((codon) => counts.set(codon, (counts.get(codon) || 0) + 1));
  return Array.from(counts.entries())
    .map(([codon, count]) => ({
      codon,
      aa: CODON_TABLE[codon] || '?',
      count,
      frequency: count / total,
    }))
    .sort((a, b) => b.count - a.count || a.codon.localeCompare(b.codon));
}

export function residueComposition(sequence) {
  const counts = new Map();
  translateFrame(String(sequence || '').toUpperCase()).split('').forEach((amino) => {
    counts.set(amino, (counts.get(amino) || 0) + 1);
  });
  return Array.from(counts.entries())
    .map(([aa, count]) => ({ aa, count }))
    .sort((a, b) => b.count - a.count || a.aa.localeCompare(b.aa));
}

// ---------- Variant diff ----------

export function diffSequences(reference, sample) {
  const ref = String(reference || '').toUpperCase();
  const smp = String(sample || '').toUpperCase();
  const length = Math.min(ref.length, smp.length);
  const mutations = [];
  for (let index = 0; index < length; index += 1) {
    if (ref[index] !== smp[index]) {
      mutations.push({ pos: index, ref: ref[index], sample: smp[index] });
    }
  }
  return mutations;
}

export function hammingDistance(reference, sample) {
  const ref = String(reference || '').toUpperCase();
  const smp = String(sample || '').toUpperCase();
  if (ref.length !== smp.length) return Infinity;
  let count = 0;
  for (let index = 0; index < ref.length; index += 1) if (ref[index] !== smp[index]) count += 1;
  return count;
}

// ---------- Full analysis ----------

export function analyzeSequence(sequence, sample = '', pamPattern = 'NGG') {
  const reference = String(sequence || '').toUpperCase();
  const comparison = String(sample || '').toUpperCase();
  const guides = findGuideTargets(reference, pamPattern)
    .map((target) => ({ ...target, score: scoreGuide(target) }))
    .sort((a, b) => b.score - a.score);
  const restriction = restrictionMap(reference);
  return {
    length: reference.length,
    gcContent: gcFraction(reference),
    meltingTemp: meltingTemp(reference),
    orfs: findOpenReadingFrames(reference),
    restrictionSites: restriction,
    primers: designPrimers(reference),
    guides,
    codonUsage: codonUsage(reference),
    aminoAcids: residueComposition(reference),
    rna: toRna(reference),
    reverseComplement: reverseComplement(reference),
    diff: comparison ? { mutations: diffSequences(reference, comparison), hamming: hammingDistance(reference, comparison) } : null,
    plane: 'L0',
  };
}

// ---------- Governance gate ----------

// Mirrors the lab's policy evaluation: germline is blocked unconditionally,
// the consent level must meet the policy requirement, and physical execution
// is never available.
export function evaluateEthics({
  editType = 'THERAPEUTIC',
  consent = 'EXPLICIT',
  simulation = true,
  evidenceLevel = 'L0',
}) {
  const policy = POLICIES.find((item) => item.editType === editType) || null;
  const researchPlane = evidenceLevel === 'L0' || evidenceLevel === 'L1';
  let allowed = false;
  let reason = '';
  let effectiveConsent = consent;

  if (editType === 'GERMLINE') {
    allowed = false;
    reason = 'BLOCKED — germline edits are prohibited, simulation or otherwise.';
    effectiveConsent = consent;
  } else if (simulation && researchPlane) {
    allowed = true;
    reason = `Research Plane ${evidenceLevel} simulation — ${policy ? policy.name : 'unclassified'}`;
    effectiveConsent = 'INFORMED';
  } else if (policy) {
    if (CONSENT_LEVELS.indexOf(consent) < CONSENT_LEVELS.indexOf(policy.consentRequired)) {
      allowed = false;
      reason = `Insufficient consent: need ${policy.consentRequired}, have ${consent}.`;
    } else if (policy.allowed) {
      allowed = simulation;
      reason = simulation
        ? `Permitted under ${policy.id} — ${policy.name}.`
        : 'Physical execution unavailable — lab is simulation-only (L0/L1).';
    } else {
      allowed = false;
      reason = `Policy ${policy.id} denies this edit class.`;
    }
  } else {
    allowed = false;
    reason = 'No governing policy registered for this edit class.';
  }

  return { allowed, reason, policy, consent: effectiveConsent, evidenceLevel };
}

// ---------- Candidate bundle ----------

export async function sha256HexText(text) {
  return sha256Hex(encoder.encode(text));
}

// Recomputes the seal exactly as the lab does:
//   SHA-256(record_id \n refSha \n sampleSha \n guide \n start)
export async function computeBundleSeal(bundle) {
  const referenceSha = await sha256HexText(bundle?.specimen?.reference_sequence || '');
  const sampleSha = await sha256HexText(bundle?.specimen?.sample_sequence || '');
  const recordId = bundle?.source?.record_id || '';
  const guide = bundle?.candidate?.guide_sequence || '';
  const start = bundle?.candidate?.start_0based ?? -1;
  const preimage = `${recordId}\n${referenceSha}\n${sampleSha}\n${guide}\n${start}`;
  return {
    referenceSha,
    sampleSha,
    computedSeal: await sha256HexText(preimage),
  };
}

// Independent validator for a `sovereign-ops.biobridge.candidate` bundle.
// Everything the bundle asserts is recomputed here; the bundle is treated as
// an untrusted source assertion, never as proof.
export async function validateCandidateBundle(bundle) {
  const errors = [];

  if (!bundle || typeof bundle !== 'object') {
    return {
      valid: false,
      errors: ['Payload is not a valid JSON object.'],
      referenceSha256: '',
      sampleSha256: '',
      computedSeal: '',
      sealMatches: false,
      policyApproved: false,
      checks: [],
    };
  }

  const checks = [];
  const record = (name, passed, detail) => checks.push({ name, passed, detail });

  if (bundle.schema !== 'sovereign-ops.biobridge.candidate' || bundle.schema_version !== 1) {
    errors.push('Invalid bundle schema or unsupported schema_version.');
    record('schema', false, bundle.schema);
  } else {
    record('schema', true, bundle.schema);
  }

  if (bundle.plane !== 'L1') {
    errors.push(`Invalid execution plane '${bundle.plane}'. Only L1 is allowed for simulation candidates.`);
    record('plane', false, bundle.plane);
  } else {
    record('plane', true, bundle.plane);
  }

  const execution = bundle.execution || {};
  const flagsClear = execution.hardware_authorized === false
    && execution.command_authorized === false
    && execution.biological_execution === false
    && execution.germline_allowed === false;
  if (!flagsClear) {
    errors.push('Hardware authorization or biological execution flags must remain strictly FALSE.');
  }
  record('authorizationFlags', flagsClear, 'hardware/command/biological/germline all false');
  if (execution.req004 !== 'NOT EVALUATED') {
    errors.push('REQ-004 must be reported as NOT EVALUATED.');
  }
  record('req004', execution.req004 === 'NOT EVALUATED', execution.req004);

  const policyId = bundle.ethics?.policy_id;
  const policyApproved = policyId === 'BIO-002' || policyId === 'BIO-004';
  if (!policyApproved) {
    errors.push(`Ethics policy ${policyId} is not approved for somatic base-repair simulation.`);
  }
  record('policy', policyApproved, policyId);

  const reference = bundle.specimen?.reference_sequence || '';
  const sample = bundle.specimen?.sample_sequence || '';
  const { referenceSha, sampleSha, computedSeal } = await computeBundleSeal(bundle);

  if (bundle.specimen?.sha256?.reference !== referenceSha) {
    errors.push('Reference sequence SHA-256 digest does not match declared value.');
  }
  record('referenceDigest', bundle.specimen?.sha256?.reference === referenceSha, referenceSha);

  if (bundle.specimen?.sha256?.sample !== sampleSha) {
    errors.push('Sample sequence SHA-256 digest does not match declared value.');
  }
  record('sampleDigest', bundle.specimen?.sha256?.sample === sampleSha, sampleSha);

  const sealMatches = bundle.source?.seal?.value === computedSeal;
  if (!sealMatches) {
    errors.push('Bundle cryptographic seal verification failed. Bundle has been tampered with.');
  }
  record('seal', sealMatches, computedSeal);

  const start = bundle.candidate?.start_0based ?? -1;
  const guide = bundle.candidate?.guide_sequence || '';
  const guideAligned = reference.slice(start, start + 20) === guide;
  if (!guideAligned) {
    errors.push('Guide sequence does not align with reference at start_0based position.');
  }
  record('guideAlignment', guideAligned, `start ${start}`);

  const cut = bundle.candidate?.cut_0based;
  const cutValid = cut === start + 17;
  if (!cutValid) {
    errors.push('Declared cut site does not match the 17 bp offset from start_0based.');
  }
  record('cutOffset', cutValid, `cut ${cut}`);

  const pam = bundle.candidate?.pam || '';
  const pamAligned = reference.slice(start + 20, start + 20 + pam.length) === pam;
  if (!pamAligned) {
    errors.push('Declared PAM does not match the reference sequence after the guide.');
  }
  record('pamAlignment', pamAligned, pam);

  return {
    valid: errors.length === 0,
    errors,
    referenceSha256: referenceSha,
    sampleSha256: sampleSha,
    computedSeal,
    sealMatches,
    policyApproved,
    checks,
  };
}

// Builds a candidate bundle for a specimen/guide pair, using the lab's
// published export shape. The seal is computed locally and independently.
export async function buildCandidateBundle({
  specimenCode = 'CUSTOM',
  reference = '',
  sample = '',
  guide = '',
  pam = '',
  pamPattern = 'NGG',
  start = 0,
  cut = start + 17,
  strand = '+',
  gcFractionValue = 0,
  policyId = 'BIO-002',
  recordId = 'ETH-000001',
  createdAt = new Date().toISOString(),
}) {
  const referenceSha = await sha256HexText(reference);
  const sampleSha = await sha256HexText(sample);
  const seal = await sha256HexText(`${recordId}\n${referenceSha}\n${sampleSha}\n${guide}\n${start}`);
  return {
    schema: 'sovereign-ops.biobridge.candidate',
    schema_version: 1,
    created_at: createdAt,
    provenance: 'SIMULATED_ONLY — NOT A PHYSICAL MEASUREMENT',
    source: {
      application: 'Sovereign Ops — Static DNA Lab',
      record_id: recordId,
      seal: { algorithm: 'SHA-256-unkeyed-not-authentication', value: seal },
    },
    plane: 'L1',
    execution: {
      mode: 'DRY-RUN',
      hardware_authorized: false,
      command_authorized: false,
      biological_execution: false,
      germline_allowed: false,
      req004: 'NOT EVALUATED',
    },
    ethics: {
      policy_id: policyId,
      source_decision: 'ALLOW',
      trust: 'UNTRUSTED_SOURCE_ASSERTION — Bio-Bridge must evaluate independently',
    },
    specimen: {
      code: specimenCode,
      reference_sequence: reference,
      sample_sequence: sample,
      sha256: { reference: referenceSha, sample: sampleSha },
    },
    candidate: {
      guide_sequence: guide,
      pam,
      pam_pattern: pamPattern,
      strand,
      start_0based: start,
      cut_0based: cut,
      gc_fraction: gcFractionValue,
    },
  };
}
