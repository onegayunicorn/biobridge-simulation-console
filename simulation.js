const SAMPLE_RATE = 250;
const WINDOW_SIZE = 250;
const TICK_MS = 240;
const SAFETY_FLOOR = 40;
// Automatic output stability filter: without it the modeled envelope crosses a
// single threshold twice per cycle and the virtual LED chatters.
const HYSTERESIS = 8;
const CONFIRM_WINDOWS = 2;
const MIN_DWELL_TICKS = 20;

const clamp = (value, min = 0, max = 100) => Math.min(max, Math.max(min, value));
const randomNoise = (amount) => (Math.random() * 2 - 1) * amount;

function goertzelPower(samples, frequency) {
  const coefficient = 2 * Math.cos((2 * Math.PI * frequency) / SAMPLE_RATE);
  let previous = 0;
  let previousTwo = 0;

  for (const sample of samples) {
    const current = sample + coefficient * previous - previousTwo;
    previousTwo = previous;
    previous = current;
  }

  const power = previous * previous + previousTwo * previousTwo - coefficient * previous * previousTwo;
  return Math.max(0, power) / (samples.length * samples.length);
}

export class SignalSimulator {
  constructor({ onSample, onLog, onOutput, onStop }) {
    this.onSample = onSample;
    this.onLog = onLog;
    this.onOutput = onOutput;
    this.onStop = onStop;
    this.timer = null;
    this.running = false;
  }

  start(config) {
    this.clearTimer();
    this.config = { ...config };
    this.running = true;
    this.elapsed = 0;
    this.tickCount = 0;
    this.lowQualityTicks = 0;
    this.qualityTotal = 0;
    this.featureTotal = 0;
    this.led = false;
    this.lastLed = null;
    this.currentQuality = 100;
    this.pendingState = null;
    this.pendingCount = 0;
    this.lastSwitchTick = -Infinity;
    this.stabilityHeld = false;
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  tick() {
    if (!this.running) return;

    const scenario = this.config.scenario;
    const noise = scenario === 'stable' ? 0.035 : scenario === 'noisy' ? 0.24 : 0.12;
    const quality = scenario === 'stable'
      ? clamp(94 + randomNoise(5))
      : scenario === 'noisy'
        ? clamp(55 + randomNoise(15))
        : clamp(18 + randomNoise(8));
    this.currentQuality = quality;
    const samples = this.createWindow(noise, scenario);
    const feature = this.config.source === 'eeg'
      ? clamp(Math.sqrt(goertzelPower(samples, 10)) * 190)
      : clamp(Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length) * 155);

    this.elapsed += TICK_MS / 1000;
    this.tickCount += 1;
    this.qualityTotal += quality;
    this.featureTotal += feature;

    const snapshot = {
      samples,
      quality,
      feature,
      sampleRate: SAMPLE_RATE,
      source: this.config.source,
      timestamp: Date.now(),
    };
    this.onSample(snapshot);

    if (quality < SAFETY_FLOOR) {
      this.lowQualityTicks += 1;
      if (this.led) this.setLed(false, 'automatic');
      if (this.lowQualityTicks === 1) {
        this.onLog('warning', 'log.qualityWarning', { quality: Math.round(quality) });
      }
      if (this.lowQualityTicks >= 3) {
        this.onLog('safety', 'log.safetyStop');
        this.stop('safety');
        return;
      }
      return;
    }
    this.lowQualityTicks = 0;

    if (this.tickCount % 12 === 0) {
      this.onLog('data', 'log.featurePublished', { value: Math.round(feature) });
    }

    if (this.config.mode === 'automatic') {
      this.updateAutomaticOutput(feature);
    } else if (this.config.mode === 'disabled' && this.led) {
      this.setLed(false, 'automatic');
    }
  }

  updateAutomaticOutput(feature) {
    const threshold = this.config.threshold;
    const onBoundary = threshold + HYSTERESIS;
    const offBoundary = threshold - HYSTERESIS;
    let wanted = null;
    if (!this.led && feature >= onBoundary) wanted = true;
    else if (this.led && feature <= offBoundary) wanted = false;

    if (wanted === null) {
      this.pendingState = null;
      this.pendingCount = 0;
      this.stabilityHeld = false;
      return;
    }
    if (wanted === this.pendingState) this.pendingCount += 1;
    else {
      this.pendingState = wanted;
      this.pendingCount = 1;
    }
    const confirmed = this.pendingCount >= CONFIRM_WINDOWS;
    const dwellElapsed = this.tickCount - this.lastSwitchTick >= MIN_DWELL_TICKS;
    if (!confirmed || !dwellElapsed) {
      if (!this.stabilityHeld) {
        this.onLog('system', 'log.outputHeld', { feature: Math.round(feature), threshold });
      }
      this.stabilityHeld = true;
      return;
    }
    this.pendingState = null;
    this.pendingCount = 0;
    this.stabilityHeld = false;
    this.lastSwitchTick = this.tickCount;
    this.setLed(wanted, 'automatic');
  }

  createWindow(noise, scenario) {
    const samples = [];
    const start = this.elapsed;
    const alphaEnvelope = 0.52 + 0.28 * Math.sin(start * 1.4);
    const gestureEnvelope = Math.pow(Math.max(0, Math.sin(start * 2.1)), 5);

    for (let index = 0; index < WINDOW_SIZE; index += 1) {
      const time = start + index / SAMPLE_RATE;
      let value;
      if (this.config.source === 'eeg') {
        const alpha = scenario === 'dropout' ? 0.04 : alphaEnvelope;
        value = alpha * Math.sin(2 * Math.PI * 10 * time)
          + 0.16 * Math.sin(2 * Math.PI * 4 * time)
          + 0.08 * Math.sin(2 * Math.PI * 22 * time)
          + randomNoise(noise);
      } else {
        const burst = scenario === 'dropout' ? 0.02 : gestureEnvelope;
        value = burst * 0.85 * Math.sin(2 * Math.PI * 38 * time)
          + 0.08 * Math.sin(2 * Math.PI * 7 * time)
          + randomNoise(noise);
      }
      samples.push(scenario === 'dropout' && index % 17 < 5 ? randomNoise(0.02) : value);
    }
    return samples;
  }

  setSource(source) {
    if (!this.running || !['eeg', 'emg'].includes(source)) return;
    this.config.source = source;
    this.lowQualityTicks = 0;
    this.onLog('system', 'log.sourceChanged', { source });
  }

  setScenario(scenario) {
    if (!this.running) return;
    this.config.scenario = scenario;
    this.lowQualityTicks = 0;
    this.onLog('system', 'log.scenarioChanged', { scenario });
  }

  setThreshold(threshold) {
    if (!this.running) return;
    this.config.threshold = threshold;
    this.pendingState = null;
    this.pendingCount = 0;
  }

  setMode(mode) {
    if (!this.running) return;
    this.config.mode = mode;
    this.pendingState = null;
    this.pendingCount = 0;
    this.stabilityHeld = false;
    this.lastSwitchTick = -Infinity;
    if (mode === 'disabled') this.setLed(false, 'automatic');
    this.onLog('system', 'log.modeChanged', { mode });
  }

  setLed(state, origin = 'manual') {
    if (!this.running) return;
    if (origin === 'manual' && this.config.mode !== 'manual') {
      this.onLog('warning', 'log.manualModeRequired');
      return;
    }
    const nextState = Boolean(state);
    if (nextState && Number.isFinite(this.currentQuality) && this.currentQuality < SAFETY_FLOOR) {
      this.onLog('warning', 'log.outputBlocked');
      return;
    }
    this.led = nextState;
    if (this.lastLed !== this.led) {
      this.lastLed = this.led;
      this.onOutput(this.led, origin);
      this.onLog(this.led ? 'device' : 'system', this.led ? 'log.ledOn' : 'log.ledOff', { origin });
    }
  }

  ping() {
    if (!this.running || this.config.mode === 'disabled') return;
    this.onLog('device', 'log.devicePing', { state: this.led ? 'on' : 'off' });
  }

  stop(reason = 'user') {
    if (!this.running) return;
    this.running = false;
    this.clearTimer();
    this.led = false;
    this.lastLed = false;
    this.pendingState = null;
    this.pendingCount = 0;
    this.stabilityHeld = false;
    this.onOutput(false, reason);
    const stats = {
      reason,
      samples: this.tickCount,
      duration: Math.round(this.tickCount * TICK_MS) / 1000,
      averageQuality: this.tickCount ? this.qualityTotal / this.tickCount : 0,
      averageFeature: this.tickCount ? this.featureTotal / this.tickCount : 0,
    };
    this.onStop(stats, { ...this.config });
  }

  clearTimer() {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = null;
  }

  dispose() {
    this.running = false;
    this.clearTimer();
  }
}
