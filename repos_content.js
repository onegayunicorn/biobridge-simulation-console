// Repository facts observed on 2026-12-19 via the public GitHub API.
// Nothing here was cloned, executed, installed, or connected.
export const repoObservationDate = '2026-12-19';

export const linkedRepos = [
  {
    id: 'bio-digital-human',
    name: 'bio-digital-human',
    url: 'https://github.com/onegayunicorn/bio-digital-human',
    claim: 'private',
    observed: 'public',
    httpStatus: 200,
    accessible: true,
    descriptionKey: 'repos.item.bioDigitalHuman.description',
    detailKey: 'repos.item.bioDigitalHuman.detail',
    language: 'TypeScript',
    pushedAt: '2026-09-22',
    branch: 'main',
    commit: 'c2509df',
    fileCount: 288,
    totalBytes: 16214328,
    tree: [
      { path: 'apps/', files: 171, noteKey: 'repos.tree.apps' },
      { path: 'packages/embedded-audit/', files: 35, noteKey: 'repos.tree.audit' },
      { path: 'services/telemetry-reference/', files: 26, noteKey: 'repos.tree.telemetry' },
      { path: 'docs/', files: 25, noteKey: 'repos.tree.docs' },
      { path: 'assets/visuals/', files: 24, noteKey: 'repos.tree.assets' },
      { path: 'manifest/', files: 3, noteKey: 'repos.tree.manifest' },
      { path: 'tools/extraction/', files: 1, noteKey: 'repos.tree.tools' },
    ],
  },
  {
    id: 'bio-bridge',
    name: 'bio-bridge',
    url: 'https://github.com/onegayunicorn/bio-bridge',
    claim: 'private',
    observed: 'not-visible',
    httpStatus: 404,
    accessible: false,
    descriptionKey: 'repos.item.bioBridge.description',
    detailKey: 'repos.item.bioBridge.detail',
  },
  {
    id: 'bioshield-gen2',
    name: 'bioshield-gen2',
    url: 'https://github.com/onegayunicorn/bioshield-gen2',
    claim: 'private',
    observed: 'not-visible',
    httpStatus: 404,
    accessible: false,
    descriptionKey: 'repos.item.bioshield.description',
    detailKey: 'repos.item.bioshield.detail',
  },
  {
    id: 'bio-link-omega-stack',
    name: 'bio-link-omega-stack',
    url: 'https://github.com/onegayunicorn/bio-link-omega-stack',
    claim: 'private',
    observed: 'not-visible',
    httpStatus: 404,
    accessible: false,
    descriptionKey: 'repos.item.omega.description',
    detailKey: 'repos.item.omega.detail',
  },
];

// Files fetched and read from bio-digital-human to define the adapter contract.
export const contractFiles = [
  { path: 'services/telemetry-reference/contracts/PROTOCOL.md', size: 1644, usedKey: 'repos.contract.protocol' },
  { path: 'services/telemetry-reference/contracts/telemetry.schema.json', size: 1830, usedKey: 'repos.contract.schema' },
  { path: 'services/telemetry-reference/backend/app/security.py', size: 2225, usedKey: 'repos.contract.security' },
  { path: 'services/telemetry-reference/backend/app/models.py', size: 2719, usedKey: 'repos.contract.models' },
  { path: 'services/telemetry-reference/backend/app/main.py', size: 3328, usedKey: 'repos.contract.main' },
];

// The adapter contract derived from the files above.
export const contractFacts = [
  { id: 'endpoint', value: 'POST /v1/telemetry' },
  { id: 'headers', value: 'X-Device-ID · X-Timestamp · X-Nonce · X-Signature' },
  { id: 'signature', value: 'HMAC-SHA256(METHOD\\nPATH\\nTIMESTAMP\\nNONCE\\nSHA256(body))' },
  { id: 'seal', value: 'SHA3-256 over sorted JSON, excluding evidence_seal' },
  { id: 'status', value: 'SIMULATED (required for synthetic data)' },
  { id: 'skew', value: '±300 s timestamp window, single-use nonce' },
];

// Channel mapping: kernel window output -> telemetry.v1 reading.
export const readingPlan = [
  { channel: 'kernel.feature', sourceKey: 'repos.plan.feature', unit: 'score', precision: 2, uncertainty: 0.01 },
  { channel: 'kernel.quality', sourceKey: 'repos.plan.quality', unit: 'percent', precision: 0, uncertainty: 0 },
  { channel: 'kernel.output', sourceKey: 'repos.plan.output', unit: 'boolean', precision: 0, uncertainty: 0 },
];

// Portals fetched read-only on the same date. Nothing was submitted to them.
export const observedPortals = [
  {
    id: 'chromagene',
    name: 'ChromaGene™ Bio Bridge Portal',
    url: 'https://chromagenesov-izyrvypr.manus.space/',
    httpStatus: 200,
    routes: [
      { path: '/', title: 'ChromaGene™ Bio Bridge Portal' },
      { path: '/dashboard', title: 'ChromaGene™ Bio Bridge Dashboard' },
    ],
    detailKey: 'repos.portal.chromagene.detail',
  },
];
