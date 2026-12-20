// Webapp-native sensor drivers for the browser kernel pipeline.
// Contract: probe() -> { status, detailKey }; open(ctx) -> read() returning 0..1 or null.
const clamp01 = (value) => Math.max(0, Math.min(1, value));

function makeVirtualDriver() {
  let phase = 0;
  return {
    id: 'virtual',
    kind: 'virtual',
    labelKey: 'kernel.drivers.virtual.label',
    summaryKey: 'kernel.drivers.virtual.summary',
    async probe() {
      return { status: 'ready', detailKey: 'kernel.probe.virtual' };
    },
    async open() {
      phase = 0;
      return () => {
        phase += 0.09;
        const carrier = 0.52 + 0.3 * Math.sin(phase) + 0.08 * Math.sin(phase * 3.1);
        return clamp01(carrier + (Math.random() - 0.5) * 0.05);
      };
    },
  };
}

function makeMicDriver() {
  return {
    id: 'mic',
    kind: 'live',
    labelKey: 'kernel.drivers.mic.label',
    summaryKey: 'kernel.drivers.mic.summary',
    async probe() {
      if (window.isSecureContext === false) return { status: 'unsupported', detailKey: 'kernel.probe.insecure' };
      if (!navigator.mediaDevices?.getUserMedia) return { status: 'unsupported', detailKey: 'kernel.probe.noMedia' };
      return { status: 'ready', detailKey: 'kernel.probe.micPermission' };
    },
    async open(ctx) {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) throw new Error('Audio unavailable');
      const audio = new AudioCtor();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 1024;
      audio.createMediaStreamSource(stream).connect(analyser);
      const buffer = new Float32Array(analyser.fftSize);
      ctx.onClose(() => {
        try { stream.getTracks().forEach((track) => track.stop()); } catch { /* already stopped */ }
        try { audio.close(); } catch { /* already closed */ }
      });
      return () => {
        analyser.getFloatTimeDomainData(buffer);
        let sum = 0;
        for (let index = 0; index < buffer.length; index += 1) sum += buffer[index] * buffer[index];
        const rms = Math.sqrt(sum / buffer.length);
        return clamp01(rms * 5);
      };
    },
  };
}

function makeMotionDriver() {
  let magnitude = null;
  return {
    id: 'motion',
    kind: 'live',
    labelKey: 'kernel.drivers.motion.label',
    summaryKey: 'kernel.drivers.motion.summary',
    async probe() {
      if (!('DeviceMotionEvent' in window)) return { status: 'unsupported', detailKey: 'kernel.probe.noMotion' };
      return { status: 'ready', detailKey: 'kernel.probe.motionPermission' };
    },
    async open(ctx) {
      const MotionEvent = window.DeviceMotionEvent;
      if (MotionEvent && typeof MotionEvent.requestPermission === 'function') {
        const granted = await MotionEvent.requestPermission();
        if (granted !== 'granted') throw new Error('Motion permission denied');
      }
      magnitude = null;
      const handler = (event) => {
        const reading = event.accelerationIncludingGravity || event.acceleration;
        if (!reading) return;
        magnitude = Math.hypot(reading.x || 0, reading.y || 0, reading.z || 0);
      };
      window.addEventListener('devicemotion', handler);
      ctx.onClose(() => window.removeEventListener('devicemotion', handler));
      return () => (magnitude === null ? null : clamp01(Math.abs(magnitude - 9.81) / 6));
    },
  };
}

function makeBatteryDriver() {
  let manager = null;
  return {
    id: 'battery',
    kind: 'live',
    labelKey: 'kernel.drivers.battery.label',
    summaryKey: 'kernel.drivers.battery.summary',
    async probe() {
      if (typeof navigator.getBattery !== 'function') return { status: 'unsupported', detailKey: 'kernel.probe.noBattery' };
      return { status: 'ready', detailKey: 'kernel.probe.battery' };
    },
    async open(ctx) {
      manager = await navigator.getBattery();
      ctx.onClose(() => { manager = null; });
      return () => (manager ? clamp01(manager.level) : null);
    },
  };
}

function makeAmbientDriver() {
  return {
    id: 'ambient',
    kind: 'live',
    labelKey: 'kernel.drivers.ambient.label',
    summaryKey: 'kernel.drivers.ambient.summary',
    async probe() {
      if (!('AmbientLightSensor' in window)) return { status: 'unsupported', detailKey: 'kernel.probe.noAmbient' };
      return { status: 'ready', detailKey: 'kernel.probe.ambient' };
    },
    async open(ctx) {
      const Sensor = window.AmbientLightSensor;
      const sensor = new Sensor({ frequency: 4 });
      sensor.start();
      ctx.onClose(() => { try { sensor.stop(); } catch { /* already stopped */ } });
      return () => (typeof sensor.illuminance === 'number' ? clamp01(sensor.illuminance / 800) : null);
    },
  };
}

export const kernelDrivers = [
  makeVirtualDriver(),
  makeMicDriver(),
  makeMotionDriver(),
  makeBatteryDriver(),
  makeAmbientDriver(),
];
