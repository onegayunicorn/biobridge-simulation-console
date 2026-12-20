// In-browser verification suite.
//
// Every check runs the code that actually ships in this app against expected
// values computed with Python (hashlib / hmac / json) from the reference
// repository. Nothing is stubbed: if the shipped crypto drifts, a check fails.
//
// The suite is read-only. It performs no network calls, touches no device
// sensor, and writes nothing to storage.

import {
  sha256Hex, hmacSha256Hex, sha3_256Hex, pythonFloat, canonicalJson,
  sealEnvelope, buildSignedRequest, selfTest,
} from './telemetry_crypto.js';
import {
  HASH_VECTORS, HMAC_VECTORS, FLOAT_VECTORS, CRC_VECTORS, FRAME_VECTORS,
  ENVELOPE_VECTOR, EVIDENCE_VECTORS, VECTOR_META,
} from './verify_vectors.js';

const encoder = new TextEncoder();
const toBytes = (text) => encoder.encode(text);

function hexToBytes(hex) {
  const clean = hex.replace(/\s+/g, '');
  const bytes = new Uint8Array(clean.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(clean.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

// CRC-16/CCITT-FALSE, matching the reference validator byte for byte.
export function crc16CcittFalse(bytes) {
  let crc = 0xFFFF;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
  }
  return crc;
}

// The reference evidence chain: sorted-key JSON over the five provenance
// fields, hashed with SHA-256 and linked to the previous record.
export function buildEvidenceChain(events) {
  let previous = EVIDENCE_VECTORS.genesisHash;
  const records = [];
  events.forEach(([event, detail], index) => {
    const payload = {
      detail,
      event,
      label: EVIDENCE_VECTORS.label,
      previous_hash: previous,
      sequence: index,
    };
    const hash = sha256Hex(toBytes(JSON.stringify(payload)));
    records.push({ ...payload, hash });
    previous = hash;
  });
  return records;
}

function check(group, name, expected, actual, detail) {
  const passed = expected === actual;
  return { group, name, passed, expected: String(expected), actual: String(actual), detail: detail || '' };
}

export function runVerification() {
  const results = [];
  const push = (entry) => results.push(entry);

  // --- 1. SHA-256 / SHA3-256 over fixed inputs -------------------------
  HASH_VECTORS.forEach((vector) => {
    const bytes = toBytes(vector.input);
    push(check('hash', `sha256:${vector.name}`, vector.sha256, sha256Hex(bytes)));
    push(check('hash', `sha3-256:${vector.name}`, vector.sha3, sha3_256Hex(bytes)));
  });

  // --- 2. HMAC-SHA256, including an over-long key -----------------------
  HMAC_VECTORS.forEach((vector) => {
    const actual = hmacSha256Hex(toBytes(vector.key), toBytes(vector.message));
    push(check('hmac', vector.name, vector.hex, actual));
  });

  // --- 3. Float serialisation against Python's repr ---------------------
  FLOAT_VECTORS.forEach((vector) => {
    push(check('float', `repr:${vector.expected}`, vector.expected, pythonFloat(vector.value)));
  });

  // --- 4. CRC-16/CCITT-FALSE over fixed inputs -------------------------
  CRC_VECTORS.forEach((vector) => {
    const actual = crc16CcittFalse(toBytes(vector.input));
    push(check('crc', vector.name, vector.expected, actual.toString(16).toUpperCase().padStart(4, '0')));
  });

  // --- 5. Frame validation: length, sync marker and byte hash ----------
  FRAME_VECTORS.forEach((vector) => {
    const bytes = hexToBytes(vector.hex);
    push(check('frame', `${vector.name}:length`, vector.length, bytes.length));
    push(check('frame', `${vector.name}:sync`, 'AA55', Array.from(bytes.slice(0, 2)).map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('')));
    push(check('frame', `${vector.name}:crc`, crc16CcittFalse(bytes.slice(0, bytes.length - 2)),
      (bytes[bytes.length - 2] << 8) | bytes[bytes.length - 1]));
    if (vector.sha256) {
      push(check('frame', `${vector.name}:sha256`, vector.sha256, sha256Hex(bytes)));
    }
  });

  // --- 6. Canonical JSON and the full telemetry.v1 envelope ------------
  const envelope = ENVELOPE_VECTOR.envelope;
  push(check('envelope', 'canonicalJson', ENVELOPE_VECTOR.canonical, canonicalJson(envelope)));
  push(check('envelope', 'seal', ENVELOPE_VECTOR.seal, sealEnvelope(envelope)));

  const sealed = {
    ...envelope,
    evidence_seal: {
      algorithm: 'SHA3-256',
      canonicalization: 'JCS-like-sorted-json',
      hash: ENVELOPE_VECTOR.seal,
    },
  };
  const request = buildSignedRequest({
    envelope: sealed,
    deviceId: envelope.device_id,
    timestamp: ENVELOPE_VECTOR.timestamp,
    nonce: ENVELOPE_VECTOR.nonce,
    secret: ENVELOPE_VECTOR.secret,
  });
  push(check('envelope', 'bodyHash', ENVELOPE_VECTOR.bodyHash, request.bodyHash));
  push(check('envelope', 'signature', ENVELOPE_VECTOR.signature, request.signature));
  push(check('envelope', 'signingString',
    `POST\n/v1/telemetry\n${ENVELOPE_VECTOR.timestamp}\n${ENVELOPE_VECTOR.nonce}\n${ENVELOPE_VECTOR.bodyHash}`,
    request.signingString));

  // Integer-typed fields must not be rendered as floats.
  push(check('envelope', 'sequenceIsInteger', '{"sequence":1}', canonicalJson({ sequence: 1 })));
  push(check('envelope', 'precisionIsInteger', '{"precision":2}', canonicalJson({ precision: 2 })));
  push(check('envelope', 'valueIsFloat', '{"value":42.0}', canonicalJson({ value: 42 })));

  // --- 7. Evidence chain parity with the Python reference --------------
  Object.entries(EVIDENCE_VECTORS.scenarios).forEach(([name, scenario]) => {
    const records = buildEvidenceChain(scenario.events);
    push(check('evidence', `${name}:length`, scenario.events.length, records.length));
    push(check('evidence', `${name}:head`, scenario.head, records[records.length - 1].hash));
    push(check('evidence', `${name}:genesisLink`, EVIDENCE_VECTORS.genesisHash, records[0].previous_hash));
    push(check('evidence', `${name}:chainLinks`,
      records.slice(1).every((record, index) => record.previous_hash === records[index].hash),
      true));
  });

  // --- 8. The shipped self-test must agree with these vectors ---------
  const shipped = selfTest();
  push(check('selfTest', 'pass', true, shipped.pass));

  const passed = results.filter((result) => result.passed).length;
  const failed = results.length - passed;
  const byGroup = {};
  results.forEach((result) => {
    if (!byGroup[result.group]) byGroup[result.group] = { passed: 0, failed: 0 };
    byGroup[result.group][result.passed ? 'passed' : 'failed'] += 1;
  });

  return {
    schema: 'biobridge.verification-report.v1',
    executionMode: 'SIMULATION_ONLY',
    generatedAt: new Date().toISOString(),
    vectors: VECTOR_META,
    summary: { total: results.length, passed, failed, byGroup },
    results,
  };
}
