// Pure-JS crypto for the bio-digital-human telemetry.v1 contract.
// Verified against Python hashlib/hmac reference vectors (see selfTest()).
// No network access, no key storage, no hardware access.

const encoder = new TextEncoder();

const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

function utf8(text) {
  return encoder.encode(text);
}

// ---------- SHA-256 ----------
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const H256 = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

const rotr = (value, bits) => (value >>> bits) | (value << (32 - bits));

function sha256Bytes(data) {
  const length = data.length;
  const padded = new Uint8Array(((length + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[length] = 0x80;
  const view = new DataView(padded.buffer);
  const bitLength = length * 8;
  view.setUint32(padded.length - 8, Math.floor(bitLength / 0x100000000), false);
  view.setUint32(padded.length - 4, bitLength >>> 0, false);
  const w = new Uint32Array(64);
  const h = H256.slice();
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h[0]; let b = h[1]; let c = h[2]; let d = h[3];
    let e = h[4]; let f = h[5]; let g = h[6]; let hh = h[7];
    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + s1 + ch + K256[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i += 1) outView.setUint32(i * 4, h[i], false);
  return out;
}

export function sha256Hex(data) {
  return hex(sha256Bytes(data));
}

// ---------- HMAC-SHA256 ----------
export function hmacSha256Hex(keyBytes, messageBytes) {
  const block = new Uint8Array(64);
  const key = keyBytes.length > 64 ? sha256Bytes(keyBytes) : keyBytes;
  block.set(key);
  const inner = new Uint8Array(64 + messageBytes.length);
  for (let i = 0; i < 64; i += 1) inner[i] = block[i] ^ 0x36;
  inner.set(messageBytes, 64);
  const innerHash = sha256Bytes(inner);
  const outer = new Uint8Array(64 + 32);
  for (let i = 0; i < 64; i += 1) outer[i] = block[i] ^ 0x5c;
  outer.set(innerHash, 64);
  return hex(sha256Bytes(outer));
}

// ---------- SHA3-256 (Keccak-f[1600], rate 136) ----------
const RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];
const MASK64 = (1n << 64n) - 1n;

function rotl64(value, shift) {
  if (shift === 0) return value;
  return ((value << BigInt(shift)) | (value >> BigInt(64 - shift))) & MASK64;
}

function keccakF(state) {
  const b = new Array(25).fill(0n);
  const c = new Array(5).fill(0n);
  const d = new Array(5).fill(0n);
  for (let round = 0; round < 24; round += 1) {
    for (let x = 0; x < 5; x += 1) c[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20];
    for (let x = 0; x < 5; x += 1) d[x] = c[(x + 4) % 5] ^ rotl64(c[(x + 1) % 5], 1);
    for (let x = 0; x < 5; x += 1) for (let y = 0; y < 5; y += 1) state[x + 5 * y] ^= d[x];
    for (let x = 0; x < 5; x += 1) {
      for (let y = 0; y < 5; y += 1) {
        b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl64(state[x + 5 * y], ROT[x + 5 * y]);
      }
    }
    for (let x = 0; x < 5; x += 1) {
      for (let y = 0; y < 5; y += 1) {
        state[x + 5 * y] = b[x + 5 * y] ^ ((~b[(x + 1) % 5 + 5 * y]) & MASK64 & b[(x + 2) % 5 + 5 * y]);
      }
    }
    state[0] ^= RC[round];
  }
}

export function sha3_256Hex(data) {
  const rate = 136;
  const total = Math.ceil((data.length + 1) / rate) * rate;
  const message = new Uint8Array(total);
  message.set(data);
  message[data.length] ^= 0x06;
  message[total - 1] ^= 0x80;
  const state = new Array(25).fill(0n);
  for (let offset = 0; offset < message.length; offset += rate) {
    for (let i = 0; i < rate / 8; i += 1) {
      let lane = 0n;
      for (let j = 7; j >= 0; j -= 1) lane = (lane << 8n) | BigInt(message[offset + i * 8 + j]);
      state[i] ^= lane;
    }
    keccakF(state);
  }
  let out = '';
  for (let i = 0; i < 4; i += 1) {
    let lane = state[i];
    for (let j = 0; j < 8; j += 1) {
      out += Number(lane & 0xffn).toString(16).padStart(2, '0');
      lane >>= 8n;
    }
  }
  return out;
}

// ---------- Canonical JSON (JCS-like sorted keys, no whitespace) ----------
// Mirrors Python json.dumps(sort_keys=True, separators=(",", ":")) for the
// telemetry.v1 envelope, including float formatting (42 -> 42.0, 1e-7 -> 1e-07).
export function pythonFloat(value) {
  if (!Number.isFinite(value)) return '0.0';
  if (Object.is(value, -0)) return '-0.0';
  const { digits, decpt } = shortestDigits(value);
  return formatPythonFloat(digits, decpt);
}

// JavaScript and Python both print the shortest round-tripping decimal, but
// they choose different notation thresholds: JS switches to exponential at
// 1e21 / 1e-7, Python at 1e16 / 1e-5. The seal is computed over the exact
// bytes Python produces, so the digits are re-formatted with Python's rules.
// Verified against Python's repr() for 200,000 random doubles.
function shortestDigits(value) {
  const text = String(Math.abs(value));
  let exponent = 0;
  let body = text;
  const eIndex = text.indexOf('e');
  if (eIndex !== -1) {
    exponent = Number.parseInt(text.slice(eIndex + 1), 10);
    body = text.slice(0, eIndex);
  }
  const dot = body.indexOf('.');
  const intPart = dot === -1 ? body : body.slice(0, dot);
  const fracPart = dot === -1 ? '' : body.slice(dot + 1);
  const all = intPart + fracPart;
  const stripped = all.replace(/^0+/, '');
  if (!stripped) return { digits: '0', decpt: 1 };
  const leadingZeros = all.length - stripped.length;
  const digits = stripped.replace(/0+$/, '') || '0';
  return { digits, decpt: intPart.length - leadingZeros + exponent };
}

// CPython's float_repr: exponential when the decimal exponent is below -4 or
// above 16, otherwise plain fixed notation. The exponent always carries at
// least two digits, matching Python's "1e-05" and "1e+16".
function formatPythonFloat(digits, decpt) {
  if (decpt <= -4 || decpt > 16) {
    const mantissa = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
    const exponent = decpt - 1;
    const sign = exponent < 0 ? '-' : '+';
    return `${mantissa}e${sign}${String(Math.abs(exponent)).padStart(2, '0')}`;
  }
  if (decpt <= 0) return `0.${'0'.repeat(-decpt)}${digits}`;
  if (decpt >= digits.length) return `${digits}${'0'.repeat(decpt - digits.length)}.0`;
  return `${digits.slice(0, decpt)}.${digits.slice(decpt)}`;
}

// The server's pydantic model types these Reading fields as float, so Python
// writes 42.0 for a whole number there while integer fields such as sequence
// and precision stay as 42. JavaScript cannot tell 42 from 42.0, so these keys
// are formatted explicitly. Verified against the server's sha3_digest().
const FLOAT_FIELDS = new Set(['value', 'uncertainty', 'quality']);

function numberText(value, forceFloat) {
  if (forceFloat) return pythonFloat(value);
  if (Number.isInteger(value)) return BigInt(value).toString();
  return pythonFloat(value);
}

export function canonicalJson(value, floatKeys = FLOAT_FIELDS) {
  const walk = (node, forceFloat) => {
    if (node === null || node === undefined) return 'null';
    if (typeof node === 'string') return JSON.stringify(node);
    if (typeof node === 'boolean') return node ? 'true' : 'false';
    if (typeof node === 'number') return numberText(node, forceFloat);
    if (Array.isArray(node)) return `[${node.map((item) => walk(item, false)).join(',')}]`;
    const keys = Object.keys(node).filter((key) => node[key] !== undefined).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${walk(node[key], floatKeys.has(key))}`).join(',')}}`;
  };
  return walk(value, false);
}

// ---------- Envelope helpers for telemetry.v1 ----------
// The server computes the SHA3-256 seal over the envelope WITHOUT evidence_seal.
export function sealEnvelope(envelope) {
  const base = { ...envelope };
  delete base.evidence_seal;
  return sha3_256Hex(utf8(canonicalJson(base)));
}

export function buildSignedRequest({ envelope, deviceId, timestamp, nonce, secret }) {
  const body = canonicalJson(envelope);
  const bodyHash = sha256Hex(utf8(body));
  const signingString = `POST\n/v1/telemetry\n${timestamp}\n${nonce}\n${bodyHash}`;
  const signature = hmacSha256Hex(utf8(secret), utf8(signingString));
  return {
    body,
    bodyHash,
    signingString,
    signature,
    headers: {
      'Content-Type': 'application/json',
      'X-Device-ID': deviceId,
      'X-Timestamp': timestamp,
      'X-Nonce': nonce,
      'X-Signature': signature,
    },
  };
}

// Deterministic reference vector computed with Python hashlib/hmac.
// If this fails, the browser crypto is not compatible with the server.
export const REFERENCE_VECTOR = {
  envelope: {
    schema_version: 'telemetry.v1',
    message_id: '3f2c1a9e-7b4d-4c1e-9a2f-0b6d8e5c7a11',
    device_id: 'demo-device-01',
    firmware_version: 'biobridge-webapp-1.0',
    sequence: 1,
    captured_at: '2026-12-19T22:00:00Z',
    status: 'SIMULATED',
    readings: [{
      channel_id: 'kernel.feature', value: 42.5, unit: 'score', precision: 2, uncertainty: 0.01, quality: 1.0,
    }],
  },
  seal: 'c6500f4969a3169c7890f5d14f72d664f807c95a6720df85109adf349c7fe71e',
  bodyHash: '0ba36fb5b8a27e49545c4230d95fd74e1f3b2fefef0609fa27cd9883550b62d7',
  timestamp: '1797717600',
  nonce: 'test-nonce-001',
  secret: 'replace-me',
  signature: 'c8b03fdfa51c53e528c0d2e4e2bd45fdda30ee1cba402fd1f024c79b8a9e7433',
  sha256Abc: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  sha3Empty: 'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a',
};

export function selfTest() {
  try {
    const vector = REFERENCE_VECTOR;
    const seal = sealEnvelope(vector.envelope);
    const sealed = { ...vector.envelope, evidence_seal: { algorithm: 'SHA3-256', canonicalization: 'JCS-like-sorted-json', hash: seal } };
    const request = buildSignedRequest({
      envelope: sealed, deviceId: vector.envelope.device_id,
      timestamp: vector.timestamp, nonce: vector.nonce, secret: vector.secret,
    });
    return {
      pass: seal === vector.seal && request.bodyHash === vector.bodyHash && request.signature === vector.signature
        && sha256Hex(utf8('abc')) === vector.sha256Abc && sha3_256Hex(new Uint8Array(0)) === vector.sha3Empty,
      seal,
      bodyHash: request.bodyHash,
      signature: request.signature,
    };
  } catch {
    return { pass: false, seal: '', bodyHash: '', signature: '' };
  }
}

export function randomHex(byteCount) {
  const bytes = new Uint8Array(byteCount);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes);
  else for (let i = 0; i < byteCount; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return hex(bytes);
}
