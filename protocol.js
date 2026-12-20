const byId = (id) => document.getElementById(id);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const toHex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();

export const protocolTokens = [
  { id: 0x01, key: 'ready', threshold: 50 },
  { id: 0x02, key: 'ack', threshold: 50 },
  { id: 0x03, key: 'wave', threshold: 65 },
  { id: 0x04, key: 'push', threshold: 70 },
  { id: 0x0a, key: 'waveHand', threshold: 65 },
  { id: 0x0b, key: 'reach', threshold: 70 },
  { id: 0x14, key: 'calm', threshold: 80 },
  { id: 0x15, key: 'attentive', threshold: 75 },
];

export function crc16(bytes) {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

export function createPattern(tokenId, directionDegrees, intensity) {
  const wavelength = 0.299792458 / 2.45;
  const spacing = wavelength / 2;
  const direction = directionDegrees * Math.PI / 180;
  return Array.from({ length: 4 }, (_, antenna) => {
    const spatialPhase = (2 * Math.PI / wavelength) * (antenna * spacing) * Math.sin(direction);
    const phase = (tokenId & 0x0f) * (Math.PI / 8) + spatialPhase;
    const amplitude = clamp(intensity * (0.8 + 0.2 * Math.cos(antenna * Math.PI / 2)), 0.1, 1);
    return { antenna, amplitude, phase, i: amplitude * Math.cos(phase), q: amplitude * Math.sin(phase) };
  });
}

export function patternToBytes(pattern) {
  const bytes = [];
  pattern.forEach(({ i, q }) => {
    bytes.push(clamp(Math.round(i * 127), -127, 127) & 0xff);
    bytes.push(clamp(Math.round(q * 127), -127, 127) & 0xff);
  });
  return Uint8Array.from(bytes);
}

export function compileFrame(payload, packetType = 0x04, antennaCount = 4) {
  if (!(payload instanceof Uint8Array) || payload.length > 255) throw new Error('Payload must be a Uint8Array of at most 255 bytes.');
  const body = Uint8Array.from([
    0xaa, 0x55, packetType, antennaCount, 0, payload.length,
    ...payload,
  ]);
  const checksum = crc16(body);
  return Uint8Array.from([...body, checksum >> 8, checksum & 0xff]);
}

export function parseFrame(bytes) {
  if (bytes.length < 8) return { valid: false, reason: 'length' };
  const sync = (bytes[0] << 8) | bytes[1];
  const payloadLength = (bytes[4] << 8) | bytes[5];
  const expectedLength = payloadLength + 8;
  if (sync !== 0xaa55) return { valid: false, reason: 'sync', sync };
  if (bytes.length !== expectedLength) return { valid: false, reason: 'length', sync, payloadLength };
  const payload = bytes.slice(6, 6 + payloadLength);
  const receivedCrc = (bytes[bytes.length - 2] << 8) | bytes[bytes.length - 1];
  const calculatedCrc = crc16(bytes.slice(0, -2));
  return {
    valid: receivedCrc === calculatedCrc,
    reason: receivedCrc === calculatedCrc ? 'valid' : 'crc',
    sync,
    packetType: bytes[2],
    antennaCount: bytes[3],
    payloadLength,
    payload,
    receivedCrc,
    calculatedCrc,
  };
}

export class ProtocolController {
  constructor({ t, toast }) {
    this.t = t;
    this.toast = toast;
    this.frame = null;
    this.originalFrame = null;
    this.corrupted = false;
    this.pattern = [];
  }

  init() {
    byId('protocolForm').addEventListener('submit', (event) => {
      event.preventDefault();
      this.compile();
    });
    byId('protocolForm').addEventListener('input', () => this.previewChanged());
    byId('protocolForm').addEventListener('change', () => this.previewChanged());
    byId('protocolReset').addEventListener('click', () => this.reset());
    byId('decodeFrameButton').addEventListener('click', () => this.decode());
    byId('corruptFrameButton').addEventListener('click', () => this.toggleCorruption());
    byId('copyFrameButton').addEventListener('click', () => this.copyFrame());
    byId('exportFrameButton').addEventListener('click', () => this.exportFrame());
    this.runSelfTest();
    this.reset();
    if ('ResizeObserver' in window) {
      this.resizeObserver = new ResizeObserver(() => this.drawConstellation());
      this.resizeObserver.observe(byId('iqCanvas').parentElement);
    }
  }

  values() {
    const token = protocolTokens.find((item) => item.id === Number(byId('tokenSelect').value)) || protocolTokens[0];
    return {
      token,
      confidence: Number(byId('confidenceRange').value) / 100,
      direction: Number(byId('directionRange').value),
      intensity: Number(byId('intensityRange').value) / 100,
    };
  }

  previewChanged() {
    this.updateControlLabels();
    this.renderPattern();
    if (this.frame) {
      this.frame = null;
      this.originalFrame = null;
      this.corrupted = false;
      byId('decodeResult').hidden = true;
      this.updateFrameUI();
    }
  }

  updateControlLabels() {
    const { token, confidence, direction, intensity } = this.values();
    byId('confidenceValue').textContent = `${Math.round(confidence * 100)}%`;
    byId('directionValue').textContent = `${direction}°`;
    byId('intensityValue').textContent = `${Math.round(intensity * 100)}%`;
    byId('tokenDescription').textContent = this.t(`protocol.tokenDescription.${token.key}`);
    const meetsThreshold = confidence * 100 >= token.threshold;
    byId('tokenThreshold').textContent = this.t(meetsThreshold ? 'protocol.thresholdMet' : 'protocol.thresholdNotMet', { value: token.threshold });
    byId('tokenThreshold').className = `tag ${meetsThreshold ? 'good' : 'warning'}`;
  }

  renderPattern() {
    const { token, direction, intensity } = this.values();
    this.pattern = createPattern(token.id, direction, intensity);
    this.drawConstellation();
    const list = byId('iqChannels');
    list.replaceChildren();
    this.pattern.forEach((channel) => {
      const row = document.createElement('li');
      const name = document.createElement('strong');
      name.textContent = `A${channel.antenna + 1}`;
      const values = document.createElement('span');
      values.textContent = `I ${channel.i >= 0 ? '+' : ''}${channel.i.toFixed(3)} · Q ${channel.q >= 0 ? '+' : ''}${channel.q.toFixed(3)}`;
      const phase = document.createElement('small');
      phase.textContent = this.t('protocol.phaseValue', { value: (channel.phase * 180 / Math.PI).toFixed(1) });
      row.append(name, values, phase);
      list.append(row);
    });
  }

  compile() {
    const { token, confidence } = this.values();
    this.renderPattern();
    const tokenBytes = Uint8Array.from([token.id, clamp(Math.round(confidence * 255), 0, 255)]);
    const payload = Uint8Array.from([...tokenBytes, ...patternToBytes(this.pattern)]);
    this.originalFrame = compileFrame(payload);
    this.frame = this.originalFrame.slice();
    this.corrupted = false;
    this.updateFrameUI();
    byId('decodeResult').hidden = true;
    this.toast(this.t('protocol.compiled'));
  }

  updateFrameUI() {
    const hasFrame = Boolean(this.frame);
    byId('frameHex').textContent = hasFrame ? toHex(this.frame) : this.t('protocol.noFrame');
    byId('frameStatus').textContent = this.t(!hasFrame ? 'protocol.waiting' : this.corrupted ? 'protocol.corrupted' : 'protocol.compiledLabel');
    byId('frameStatus').className = `tag ${!hasFrame ? 'neutral' : this.corrupted ? 'warning' : 'good'}`;
    ['decodeFrameButton', 'corruptFrameButton', 'copyFrameButton', 'exportFrameButton'].forEach((id) => { byId(id).disabled = !hasFrame; });
    byId('corruptFrameButton').textContent = this.t(this.corrupted ? 'protocol.restoreFrame' : 'protocol.corruptFrame');
    if (!hasFrame) {
      byId('frameMeta').textContent = this.t('protocol.frameMetaEmpty');
      return;
    }
    const parsed = parseFrame(this.frame);
    byId('frameMeta').textContent = this.t('protocol.frameMeta', {
      type: `0x${String(parsed.packetType).padStart(2, '0').toUpperCase()}`,
      antennas: parsed.antennaCount,
      payload: parsed.payloadLength,
      crc: `0x${parsed.receivedCrc.toString(16).padStart(4, '0').toUpperCase()}`,
    });
  }

  toggleCorruption() {
    if (!this.frame || !this.originalFrame) return;
    this.corrupted = !this.corrupted;
    this.frame = this.originalFrame.slice();
    if (this.corrupted) this.frame[6] ^= 0x01;
    byId('decodeResult').hidden = true;
    this.updateFrameUI();
  }

  decode() {
    if (!this.frame) return;
    const parsed = parseFrame(this.frame);
    const panel = byId('decodeResult');
    panel.hidden = false;
    byId('decodeStatus').textContent = this.t(parsed.valid ? 'protocol.decodeValid' : 'protocol.decodeInvalid');
    byId('decodeStatus').className = `tag ${parsed.valid ? 'good' : 'danger'}`;
    byId('decodeReason').textContent = this.t(`protocol.reason.${parsed.reason}`);
    const token = parsed.valid && parsed.payload?.length >= 2
      ? protocolTokens.find((item) => item.id === parsed.payload[0])
      : null;
    byId('decodeToken').textContent = token ? this.t(`protocol.token.${token.key}`) : this.t('protocol.notAvailable');
    byId('decodeConfidence').textContent = token ? `${Math.round(parsed.payload[1] / 255 * 100)}%` : this.t('protocol.notAvailable');
    byId('decodeCrc').textContent = parsed.receivedCrc === undefined ? this.t('protocol.notAvailable') : this.t('protocol.crcComparison', {
      received: parsed.receivedCrc.toString(16).padStart(4, '0').toUpperCase(),
      calculated: parsed.calculatedCrc.toString(16).padStart(4, '0').toUpperCase(),
    });
    panel.classList.toggle('invalid', !parsed.valid);
  }

  reset() {
    byId('protocolForm').reset();
    this.frame = null;
    this.originalFrame = null;
    this.corrupted = false;
    byId('decodeResult').hidden = true;
    this.updateControlLabels();
    this.renderPattern();
    this.updateFrameUI();
  }

  runSelfTest() {
    const knownAnswer = crc16(Array.from('123456789', (character) => character.charCodeAt(0))) === 0x29b1;
    const sample = compileFrame(Uint8Array.from([0x03, 0xff, 0x01, 0x02]));
    const roundTrip = parseFrame(sample).valid;
    const passed = knownAnswer && roundTrip;
    byId('protocolSelfTest').textContent = this.t(passed ? 'protocol.selfTestPass' : 'protocol.selfTestFail');
    byId('protocolSelfTest').className = `tag ${passed ? 'good' : 'danger'}`;
  }

  async copyFrame() {
    if (!this.frame) return;
    const text = toHex(this.frame);
    try {
      await navigator.clipboard.writeText(text);
      this.toast(this.t('protocol.copied'));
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
        this.toast(this.t('protocol.copied'));
      } catch {
        this.toast(this.t('protocol.copyError'), 'error');
      }
    }
  }

  exportFrame() {
    if (!this.frame) return;
    try {
      const { token, confidence, direction, intensity } = this.values();
      const parsed = parseFrame(this.originalFrame);
      const payload = {
        schema: 'biobridge.protocol-reference.v1',
        simulationOnly: true,
        disclaimer: this.t('protocol.exportDisclaimer'),
        token: token.key,
        confidence,
        directionDegrees: direction,
        intensity,
        frameHex: toHex(this.originalFrame),
        crc16: parsed.receivedCrc,
        selfTest: 'CRC-16/CCITT-FALSE known answer 0x29B1; local round trip',
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'biobridge-protocol-reference.json';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.toast(this.t('protocol.exported'));
    } catch {
      this.toast(this.t('protocol.exportError'), 'error');
    }
  }

  drawConstellation() {
    const canvas = byId('iqCanvas');
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const width = rect.width;
    const height = rect.height;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) * 0.38;
    const styles = getComputedStyle(document.documentElement);
    context.clearRect(0, 0, width, height);
    context.strokeStyle = styles.getPropertyValue('--border');
    context.lineWidth = 1;
    context.beginPath(); context.moveTo(0, cy); context.lineTo(width, cy); context.moveTo(cx, 0); context.lineTo(cx, height); context.stroke();
    context.beginPath(); context.arc(cx, cy, radius, 0, Math.PI * 2); context.stroke();
    context.beginPath(); context.arc(cx, cy, radius * 0.5, 0, Math.PI * 2); context.stroke();
    this.pattern.forEach((channel, index) => {
      const x = cx + channel.i * radius;
      const y = cy - channel.q * radius;
      context.strokeStyle = styles.getPropertyValue('--primary');
      context.globalAlpha = 0.35 + index * 0.12;
      context.beginPath(); context.moveTo(cx, cy); context.lineTo(x, y); context.stroke();
      context.globalAlpha = 1;
      context.fillStyle = styles.getPropertyValue(index % 2 ? '--warning' : '--primary');
      context.beginPath(); context.arc(x, y, 6, 0, Math.PI * 2); context.fill();
      context.fillStyle = styles.getPropertyValue('--text');
      context.font = '11px monospace';
      context.fillText(`A${index + 1}`, x + 9, y - 9);
    });
    context.globalAlpha = 1;
  }

  handleViewEnter() {
    this.drawConstellation();
  }
}
