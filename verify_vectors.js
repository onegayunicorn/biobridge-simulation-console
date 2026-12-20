// Reference vectors for the in-app verification suite.
//
// Every expected value in this file was computed with Python's hashlib, hmac
// and json against the reference implementation in bio-digital-human
// (services/telemetry-reference) and the standalone SG1-SG5 validator script.
// Nothing here was produced by the browser code under test.
//
// The vectors pin down the two places where a browser implementation is most
// likely to drift from the server:
//   1. float serialisation (JavaScript and Python choose different notation
//      thresholds), and
//   2. hashing a frame (the reference hashes decoded bytes, not hex text).

export const VECTOR_META = {
  generatedWith: 'python hashlib / hmac / json',
  sourceContract: 'bio-digital-human services/telemetry-reference (telemetry.v1)',
  sourceValidator: 'validate_sg_interlocks.py (SG1-SG5 reference)',
  observationDate: '2026-12-19',
};

// SHA-256 and SHA3-256 over fixed byte strings.
export const HASH_VECTORS = [
  { name: 'abc', input: 'abc', sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', sha3: '3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532' },
  { name: 'empty', input: '', sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', sha3: 'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a' },
  { name: 'fox', input: 'The quick brown fox jumps over the lazy dog', sha256: 'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592', sha3: '69070dda01975c8c120c3aada1b282394e7f032fa9cf32f4cb2259a0897dfc04' },
  { name: 'unicode', input: 'héllo — ünïcode ✓', sha256: 'a9c2e7b66ecac8ea0c6ef7c82b495a3e4b80f77283fd8cf488a6df6eec68c154', sha3: '808501620d22fb5564500c680249e46b05b586e494917d60a956fc28459045b6' },
  { name: 'block55', input: 'x'.repeat(55), sha256: 'd5e285683cd4efc02d021a5c62014694958901005d6f71e89e0989fac77e4072', sha3: 'eda53787af69bbe03d68cee92db97ef80d6614729997bef9e11eeea25d28d4fc' },
  { name: 'block56', input: 'x'.repeat(56), sha256: '04c26261370ee7541549d16dee320c723e3fd14671e66a099afe0a377c16888e', sha3: '96f312a18df3bc7abfa168016f664dd27fff04c821c9c7c91eefcf4b09fc9f01' },
  { name: 'block64', input: 'x'.repeat(64), sha256: '7ce100971f64e7001e8fe5a51973ecdfe1ced42befe7ee8d5fd6219506b5393c', sha3: 'ebfb7592668a75a51c15ba71c7557f210d515edb508d3f3cc5fe695d25dce857' },
  { name: 'long1000', input: 'biobridge-'.repeat(125).slice(0, 1000), sha256: '96ba767a03a8ddbd15ae2fe1a36bebe6c9cba838db0db4bf88525c7173924c33', sha3: 'b0baacd38223d283261ebc6e210fea1ab15148eb387e0a429b142f14a5fe7c38' },
];

// HMAC-SHA256, including a key longer than the 64-byte block size.
export const HMAC_VECTORS = [
  {
    name: 'referenceSigningString',
    key: 'replace-me',
    message: 'POST\n/v1/telemetry\n1797717600\ntest-nonce-001\n0ba36fb5b8a27e49545c4230d95fd74e1f3b2fefef0609fa27cd9883550b62d7',
    hex: 'c8b03fdfa51c53e528c0d2e4e2bd45fdda30ee1cba402fd1f024c79b8a9e7433',
  },
  {
    name: 'longKey',
    key: 'k'.repeat(100),
    message: 'biobridge-hmac-long-key',
    hex: 'f0e2419b1cc25993ea374c6174c3e502d93a64794eb5ad686e51b37000f9cbf5',
  },
];

// Python's float repr for values where JavaScript's String(number) disagrees.
// These are the values the evidence seal is most sensitive to.
export const FLOAT_VECTORS = [
  { value: 42.0, expected: '42.0' },
  { value: 1.0, expected: '1.0' },
  { value: 0.5, expected: '0.5' },
  { value: 0.1, expected: '0.1' },
  { value: 42.5, expected: '42.5' },
  { value: 0.01, expected: '0.01' },
  { value: 0.98, expected: '0.98' },
  { value: 0.07, expected: '0.07' },
  { value: 0.001, expected: '0.001' },
  { value: 0.0001, expected: '0.0001' },
  { value: 1e-5, expected: '1e-05' },
  { value: 1e-6, expected: '1e-06' },
  { value: 1e-7, expected: '1e-07' },
  { value: 1.2e-5, expected: '1.2e-05' },
  { value: 1.5e-5, expected: '1.5e-05' },
  { value: 1e15, expected: '1000000000000000.0' },
  { value: 1e16, expected: '1e+16' },
  { value: 1e20, expected: '1e+20' },
  { value: 1e21, expected: '1e+21' },
  { value: 1.5e16, expected: '1.5e+16' },
  { value: 1000000000000000, expected: '1000000000000000.0' },
  { value: 1234567890123456, expected: '1234567890123456.0' },
  { value: 0.30000000000000004, expected: '0.30000000000000004' },
  { value: 5e-324, expected: '5e-324' },
];

// CRC-16/CCITT-FALSE over fixed inputs, as used by the SG3 frame validator.
export const CRC_VECTORS = [
  { name: 'check123456789', input: '123456789', expected: '29B1' },
  { name: 'checkEmpty', input: '', expected: 'FFFF' },
  { name: 'checkA', input: 'A', expected: 'B915' },
];

// Synthetic frames and the exact SHA-256 of their decoded bytes.
export const FRAME_VECTORS = [
  { name: 'default', hex: 'AA55020400020ACD3E97', length: 10, sha256: '88b304ff6f848c1cdd69d4d473ec0c2512688028975c7ab028bce353996124b7' },
  { name: 'type04', hex: 'AA55040400080ACDEF0102030405C6E4', length: 16, sha256: '6858e13e1ff877ab444c84c1b5bea9e31994006a6eaf349d0757543e90be15a6' },
  { name: 'channels3', hex: 'AA55020300020ACD5943', length: 10, sha256: '37ff501bbe3dd33d8cb1f5d1641bb06063d231daa4f4ac6755a54f8168dab3db' },
  { name: 'payload1', hex: 'AA55020400010AE813', length: 9, sha256: '0f98dfa49daab44c7b45085040a750fead4d32fc0d740fd965550745d6291aaa' },
];

// The full telemetry.v1 envelope, its canonical bytes, seal, body hash and
// signature. The canonical string is byte-identical to what the reference
// service produces with json.dumps(sort_keys=True, separators=(",", ":")).
export const ENVELOPE_VECTOR = {
  envelope: {
    schema_version: 'telemetry.v1',
    message_id: '3f2c1a9e-7b4d-4c1e-9a2f-0b6d8e5c7a11',
    device_id: 'demo-device-01',
    firmware_version: 'biobridge-webapp-1.0',
    sequence: 1,
    captured_at: '2026-12-19T22:00:00Z',
    status: 'SIMULATED',
    readings: [{
      channel_id: 'kernel.feature',
      value: 42.5,
      unit: 'score',
      precision: 2,
      uncertainty: 0.01,
      quality: 1.0,
    }],
  },
  canonical: '{"captured_at":"2026-12-19T22:00:00Z","device_id":"demo-device-01","firmware_version":"biobridge-webapp-1.0","message_id":"3f2c1a9e-7b4d-4c1e-9a2f-0b6d8e5c7a11","readings":[{"channel_id":"kernel.feature","precision":2,"quality":1.0,"uncertainty":0.01,"unit":"score","value":42.5}],"schema_version":"telemetry.v1","sequence":1,"status":"SIMULATED"}',
  seal: 'c6500f4969a3169c7890f5d14f72d664f807c95a6720df85109adf349c7fe71e',
  bodyHash: '0ba36fb5b8a27e49545c4230d95fd74e1f3b2fefef0609fa27cd9883550b62d7',
  timestamp: '1797717600',
  nonce: 'test-nonce-001',
  secret: 'replace-me',
  signature: 'c8b03fdfa51c53e528c0d2e4e2bd45fdda30ee1cba402fd1f024c79b8a9e7433',
};

// Evidence-chain heads for the reference controller, so the browser evidence
// hash can be compared with the Python chain position by position.
export const EVIDENCE_VECTORS = {
  genesisHash: '0'.repeat(64),
  label: 'SIMULATED DATA — NOT A PHYSICAL MEASUREMENT',
  scenarios: {
    bootOnly: { events: [['BOOT', 'Default disarmed state']], head: '58f175fcf8a23afc88fb7fde6014eb9dce3569d671a5219aeb052de3f36c7b88' },
    armedVirtual: {
      events: [
        ['BOOT', 'Default disarmed state'],
        ['SG1', 'Synthetic session armed; hardware remains false'],
        ['OUTPUT', 'virtual_output=1; reason=Synthetic virtual output only'],
        ['SG1', 'Virtual output changed; no hardware access'],
      ],
      head: '6060dad351ca701bb1d347772cafdee96cc212674088931e2f3b1a7d0924d645',
    },
    armedStop: {
      events: [
        ['BOOT', 'Default disarmed state'],
        ['SG1', 'Synthetic session armed; hardware remains false'],
        ['OUTPUT', 'virtual_output=1; reason=Synthetic virtual output only'],
        ['SG1', 'Virtual output changed; no hardware access'],
        ['OUTPUT', 'virtual_output=0; reason=STOP requested'],
        ['SG1', 'STOP accepted; neutral output'],
      ],
      head: 'ad03504192b638976ae96c8d5f11afae1ceb4aaa3715ab900502ebe65f8d0b44',
    },
    armedTelemetry: {
      events: [
        ['BOOT', 'Default disarmed state'],
        ['SG1', 'Synthetic session armed; hardware remains false'],
        ['OUTPUT', 'virtual_output=1; reason=Synthetic virtual output only'],
        ['SG1', 'Virtual output changed; no hardware access'],
        ['SG5', 'Valid synthetic telemetry; frame_sha256=88b304ff6f848c1cdd69d4d473ec0c2512688028975c7ab028bce353996124b7'],
      ],
      head: '5cd6ea3409ec980286551ead09a2a81953181847e666c7756284b78c9b1d6b7a',
    },
  },
};
