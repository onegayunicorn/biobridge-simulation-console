// Reference data for the Sovereign DNA Lab integration.
//
// The curated specimens were read from the live lab's public index
// (GET https://dna-sovereign-lab.lovable.app/api/public/dna/datasets) on the
// observation date. The expected analysis values were computed independently
// in Python from the lab's published algorithms, and the bundle seals were
// computed with Python's hashlib. Nothing here was produced by the browser
// code under test.

export const DNA_OBSERVATION_DATE = '2026-12-20';
export const DNA_LAB_ORIGIN = 'https://dna-sovereign-lab.lovable.app';

export const DNA_SPECIMENS = [
  {
    code: 'DS-001',
    name: 'Sovereign baseline cassette',
    organism: 'synthetic',
    category: 'reference',
    reference_seq: 'ATGGCCTTGACCGAAGGCTTACCGGAGTCAGGCTTAACCGGATCAGGCTTAGCCGGAATGACCTTGGCCGAATAG',
    sample_seq: 'ATGGCCTTGACCGAAGGCTTACCGGAGTCAGGCTTAACCGGATCAGGCTTAGCCGCAATGACCTTGGACGAATAG',
    notes: 'Baseline cassette with two engineered point substitutions in the sample strand.',
  },
  {
    code: 'DS-002',
    name: 'Beta-globin fragment (HBB codon 6)',
    organism: 'human',
    category: 'clinical',
    reference_seq: 'ATGGTGCATCTGACTCCTGAGGAGAAGTCTGCCGTTACTGCCCTGTGGGGCAAGGTGAACGTGGATGAAGTTGGT',
    sample_seq: 'ATGGTGCATCTGACTCCTGTGGAGAAGTCTGCCGTTACTGCCCTGTGGGGCAAGGTGAACGTGGATGAAGTTGGT',
    notes: 'Sample carries the classic A>T substitution at codon 6 used in sickle-cell teaching sets.',
  },
  {
    code: 'DS-003',
    name: 'CFTR exon 10 window',
    organism: 'human',
    category: 'clinical',
    reference_seq: 'ATGCAAAGGAAAGATCAAGGCAAAGATCAAGGTAAAGATCAAGGCAAAGATCAAGGTAAAGATCAAGGCTAATAG',
    sample_seq: 'ATGCAAAGGAAAGATCAAGGCAAAGATCAAGGTAAAGATCAAGGCAAAGATCAAGGTAAAGATGAAGGCTAATAG',
    notes: 'Synthetic exon-10-like window with a single missense variant for repair simulation.',
  },
  {
    code: 'DS-004',
    name: 'GC-rich promoter probe',
    organism: 'synthetic',
    category: 'engineering',
    reference_seq: 'ATGGGCCGCGGCCGCGGGCCCGGGCTCGAGGCGGCCGCGGGCCCGGGCCGCGGCCGCGGGCCCGGGGCCGGGTAG',
    sample_seq: 'ATGGGCCGCGGCCGCGGGCCCGGGCTCGAGGCGGCCGCGGGCCCGGGCCGCAGGCCCGGGGCCGGGTAG',
    notes: 'High-GC construct for restriction mapping (NotI, XhoI, SmaI) and primer stress tests.',
  },
  {
    code: 'DS-005',
    name: 'AT-rich intergenic spacer',
    organism: 'synthetic',
    category: 'engineering',
    reference_seq: 'ATGAATTCAAATTTAAATTTAAATTTAAAGCTTAAATTTAAATTTAAATTTAAATTTAAAGGATCCAAATTATAG',
    sample_seq: 'ATGAATTCAAATTTAAATTTAAATTTAAAGCTTAAATTTAAATTTAAATTTAAATTTAAAGGATCCAAATTATAG',
    notes: 'Low-complexity spacer with EcoRI/HindIII/BamHI sites; sample matches reference (identity control).',
  },
  {
    code: 'DS-006',
    name: 'CRISPR guide-dense target',
    organism: 'synthetic',
    category: 'engineering',
    reference_seq: 'ATGACCGGTGGCTTAGGCTTTGGGCTTAGGGCTTAGGGCTTAGGGCTTAGGGCTTAGGGACCTTGGCCGAATTAG',
    sample_seq: 'ATGACCGGTGGCTTAGGCTTTGGGCTTAGGGCTTAGGGCTTAGCGCTTAGGGCTTAGGGACCTTGGCCGAATTAG',
    notes: 'Dense NGG PAM landscape for guide scoring and off-target comparison drills.',
  },
];

// Expected analysis output, computed in Python from the lab's algorithms.
export const DNA_VECTORS = {
  'DS-001': {
    shaReference: 'b27f2ee92d974dc59be1791669b48993cae4bdcb88b6aeaecbaae70a8723780f',
    shaSample: '0b1bf73036acd356ca13b8c2285bbd2297817770d78dc95a66a364d0fbf45bd9',
    length: 75,
    orf: { frame: 1, start: 0, end: 75, length: 75, protein: 'MALTEGLPESGLTGSGLAGMTLAE' },
    restriction: [
      { enzyme: 'HaeIII', site: 'GGCC', positions: [2, 65], cuts: [4, 67], fragments: [4, 63, 8] },
    ],
    primers: {
      forward: 'CCTTGACCGAAGGCTTAC',
      reverse: 'ATTCGGCCAAGGTCATTC',
      forwardTm: 50.32222222222223,
      reverseTm: 48.04444444444445,
      forwardGc: 0.5555555555555556,
      reverseGc: 0.5,
      productSize: 69,
      score: 1,
    },
    guideCount: 6,
    guideScores: [1, 1, 0.914286, 0.914286, 0.828571, 0.828571],
    topGuide: 'TTACCGGAGTCAGGCTTAAC',
    topGuidePam: 'CGG',
    codonTop: { codon: 'ACC', count: 3 },
    residueTop: { aa: 'G', count: 5 },
    mutations: [
      { pos: 55, ref: 'G', sample: 'C' },
      { pos: 67, ref: 'C', sample: 'A' },
    ],
  },
  'DS-002': {
    shaReference: 'd5b2c25463a9a2a1730cbab7de6d7b219fc7c1a40387d9e233ebea32dfd1a787',
    shaSample: '91c264185f5f4cab51fa2705d0d84e3faf8228c8b0b0b447df11854c65450e49',
    length: 75,
    gcContent: 0.546667,
    meltingTemp: 78.348,
    orf: { frame: 1, start: 0, end: 75, length: 75, protein: 'MVHLTPEEKSAVTALWGKVNVDEVG' },
    restriction: [],
    primers: {
      forward: 'TGGTGCATCTGACTCCTG',
      reverse: 'CCAACTTCATCCACGTTC',
      forwardTm: 50.32222222222223,
      reverseTm: 48.04444444444445,
      forwardGc: 0.5555555555555556,
      reverseGc: 0.5,
      productSize: 73,
      score: 1,
    },
    guideCount: 6,
    guideScores: [0.914286, 0.828571, 0.828571, 0.828571, 0.742857, 0.742857],
    topGuide: 'AAGGTGAACGTGGATGAAGT',
    topGuidePam: 'TGG',
    mutations: [{ pos: 19, ref: 'A', sample: 'T' }],
  },
  'DS-006': {
    shaReference: '07f36ff98af70b3f616c660b56dc20d6f279e65d9307ca07a935130fb29eb4ea',
    shaSample: 'f0c8f96486a30bbf35ba2f8b10d1e1c3b03f469e9dd5193933877f39331cb7df',
    length: 75,
    guideCount: 13,
    topGuide: 'TGGCTTAGGCTTTGGGCTTA',
    topGuidePam: 'GGG',
    // Single substitution at position 43 (G>C), matching the live dataset.
    mutations: [{ pos: 43, ref: 'G', sample: 'C' }],
  },
};

// Bundle seal vectors: SHA-256(record_id \n refSha \n sampleSha \n guide \n start).
export const DNA_BUNDLE_VECTORS = {
  'DS-002': {
    recordId: 'ETH-000001',
    referenceSha: 'd5b2c25463a9a2a1730cbab7de6d7b219fc7c1a40387d9e233ebea32dfd1a787',
    sampleSha: '91c264185f5f4cab51fa2705d0d84e3faf8228c8b0b0b447df11854c65450e49',
    guide: 'AAGGTGAACGTGGATGAAGT',
    start: 51,
    seal: 'a3974872edb25fc1cc365690ae3704cbc51611731486c90427d77e282cdcb666',
  },
  'DS-006': {
    recordId: 'ETH-000001',
    referenceSha: '07f36ff98af70b3f616c660b56dc20d6f279e65d9307ca07a935130fb29eb4ea',
    sampleSha: 'f0c8f96486a30bbf35ba2f8b10d1e1c3b03f469e9dd5193933877f39331cb7df',
    guide: 'TGGCTTAGGCTTTGGGCTTA',
    start: 8,
    seal: '1870fee7d25f96367f95b2d61be6c445a00dff66e3aeba20f0a28d3bcf25e555',
  },
  tampered: {
    referenceSha: 'd5b2c25463a9a2a1730cbab7de6d7b219fc7c1a40387d9e233ebea32dfd1a787',
    sampleSha: '91c264185f5f4cab51fa2705d0d84e3faf8228c8b0b0b447df11854c65450e49',
    guide: 'AAGGTGAACGTGGATGAAGA',
    start: 51,
    seal: '0ca8b7e0af18b450a354243f6325141c29d41ffaa007e659e0440cd334b6c920',
  },
};
