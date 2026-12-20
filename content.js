export const architectureModules = {
  sensors: {
    eyebrow: 'module.sensors.eyebrow', title: 'module.sensors.title',
    description: 'module.sensors.description',
    points: ['module.sensors.point1', 'module.sensors.point2', 'module.sensors.point3'],
    tag: 'module.sensors.tag', footer: 'module.sensors.footer',
  },
  manager: {
    eyebrow: 'module.manager.eyebrow', title: 'module.manager.title',
    description: 'module.manager.description',
    points: ['module.manager.point1', 'module.manager.point2', 'module.manager.point3'],
    tag: 'module.manager.tag', footer: 'module.manager.footer',
  },
  scheduler: {
    eyebrow: 'module.scheduler.eyebrow', title: 'module.scheduler.title',
    description: 'module.scheduler.description',
    points: ['module.scheduler.point1', 'module.scheduler.point2', 'module.scheduler.point3'],
    tag: 'module.scheduler.tag', footer: 'module.scheduler.footer',
  },
  eventbus: {
    eyebrow: 'module.eventbus.eyebrow', title: 'module.eventbus.title',
    description: 'module.eventbus.description',
    points: ['module.eventbus.point1', 'module.eventbus.point2', 'module.eventbus.point3'],
    tag: 'module.eventbus.tag', footer: 'module.eventbus.footer',
  },
  security: {
    eyebrow: 'module.security.eyebrow', title: 'module.security.title',
    description: 'module.security.description',
    points: ['module.security.point1', 'module.security.point2', 'module.security.point3'],
    tag: 'module.security.tag', footer: 'module.security.footer',
  },
  devices: {
    eyebrow: 'module.devices.eyebrow', title: 'module.devices.title',
    description: 'module.devices.description',
    points: ['module.devices.point1', 'module.devices.point2', 'module.devices.point3'],
    tag: 'module.devices.tag', footer: 'module.devices.footer',
  },
  logger: {
    eyebrow: 'module.logger.eyebrow', title: 'module.logger.title',
    description: 'module.logger.description',
    points: ['module.logger.point1', 'module.logger.point2', 'module.logger.point3'],
    tag: 'module.logger.tag', footer: 'module.logger.footer',
  },
};

export const drivers = [
  {
    id: 'base-sensor', name: 'BaseSensor', category: 'sensor', icon: 'wave',
    path: 'src/sensors/base_sensor.py', summaryKey: 'driver.baseSensor.summary', safetyKey: 'driver.baseSensor.safety',
    methods: ['connect()', 'read()', 'close()'],
    code: 'class BaseSensor(ABC):\n    @abstractmethod\n    async def connect(self) -> None: ...\n\n    @abstractmethod\n    async def read(self) -> SignalPacket: ...\n\n    @abstractmethod\n    async def close(self) -> None: ...',
  },
  {
    id: 'openbci', name: 'OpenBCISensor', category: 'sensor', icon: 'wave',
    path: 'src/sensors/openbci.py', summaryKey: 'driver.openbci.summary', safetyKey: 'driver.openbci.safety',
    methods: ['connect()', 'read()', 'close()'],
    code: 'class OpenBCISensor(BaseSensor):\n    async def connect(self) -> None:\n        # Open serial or UDP transport\n        ...\n\n    async def read(self) -> EEGPacket:\n        # Validate sync byte and packet length\n        ...',
  },
  {
    id: 'muse', name: 'MuseSensor', category: 'sensor', icon: 'wave',
    path: 'src/sensors/muse.py', summaryKey: 'driver.muse.summary', safetyKey: 'driver.muse.safety',
    methods: ['connect()', 'read()', 'close()'],
    code: 'class MuseSensor(BaseSensor):\n    async def connect(self) -> None:\n        # Discover and pair with user approval\n        ...\n\n    async def read(self) -> EEGPacket:\n        # Normalize channels and timestamps\n        ...',
  },
  {
    id: 'myo', name: 'MyoEMGSensor', category: 'sensor', icon: 'wave',
    path: 'src/sensors/myo_emg.py', summaryKey: 'driver.myo.summary', safetyKey: 'driver.myo.safety',
    methods: ['connect()', 'read()', 'close()'],
    code: 'class MyoEMGSensor(BaseSensor):\n    async def connect(self) -> None:\n        # Request explicit BLE permission\n        ...\n\n    async def read(self) -> EMGPacket:\n        # Return calibrated, timestamped samples\n        ...',
  },
  {
    id: 'polar', name: 'PolarHRSensor', category: 'sensor', icon: 'wave',
    path: 'src/sensors/polar_hr.py', summaryKey: 'driver.polar.summary', safetyKey: 'driver.polar.safety',
    methods: ['connect()', 'read()', 'close()'],
    code: 'class PolarHRSensor(BaseSensor):\n    async def connect(self) -> None:\n        # Connect only after consent\n        ...\n\n    async def read(self) -> HeartRatePacket:\n        # Publish HR and quality metadata\n        ...',
  },
  {
    id: 'ble', name: 'BLEDevice', category: 'device', icon: 'box',
    path: 'src/devices/ble_device.py', summaryKey: 'driver.ble.summary', safetyKey: 'driver.ble.safety',
    methods: ['connect()', 'write()', 'disconnect()'],
    code: 'class BLEDevice(BaseDevice):\n    async def connect(self) -> None: ...\n\n    async def write(self, characteristic: str,\n                   payload: bytes) -> None:\n        # Validate payload before writing\n        ...\n\n    async def disconnect(self) -> None: ...',
  },
  {
    id: 'arduino', name: 'ArduinoLED', category: 'device', icon: 'box',
    path: 'src/devices/arduino_led.py', summaryKey: 'driver.arduino.summary', safetyKey: 'driver.arduino.safety',
    methods: ['set_led(bool)', 'neutral()'],
    code: 'class ArduinoLED(BLEDevice):\n    async def set_led(self, state: bool) -> None:\n        payload = bytes([1 if state else 0])\n        await self.write(LED_CHAR_UUID, payload)\n\n    async def neutral(self) -> None:\n        await self.set_led(False)',
  },
  {
    id: 'vr', name: 'VRGlasses', category: 'device', icon: 'box',
    path: 'src/devices/vr_glasses.py', summaryKey: 'driver.vr.summary', safetyKey: 'driver.vr.safety',
    methods: ['connect()', 'send()', 'neutral()'],
    code: 'class VRGlasses(BaseDevice):\n    async def send(self, command: Command) -> None:\n        # Allowlisted, bounded commands only\n        ...\n\n    async def neutral(self) -> None:\n        # Return display to a safe default\n        ...',
  },
  {
    id: 'processing', name: 'SignalProcessor', category: 'core', icon: 'grid',
    path: 'src/utils/data_processing.py', summaryKey: 'driver.processing.summary', safetyKey: 'driver.processing.safety',
    methods: ['filter()', 'alpha_power()', 'features()'],
    code: 'def bandpass(samples, fs, low=0.5, high=45): ...\n\ndef notch(samples, fs, frequency=60): ...\n\ndef alpha_power(samples, fs=250) -> float:\n    # Welch PSD, integrated over 8–12 Hz\n    ...',
  },
  {
    id: 'quality', name: 'SignalQuality', category: 'core', icon: 'shield',
    path: 'src/utils/signal_quality.py', summaryKey: 'driver.quality.summary', safetyKey: 'driver.quality.safety',
    methods: ['snr()', 'artifacts()', 'is_good()'],
    code: 'def is_signal_good(packet, threshold=0.4) -> bool:\n    # Check range, flatlines, artifacts and SNR\n    ...\n\ndef quality_flag(packet) -> QualityFlag:\n    # Return evidence, never a diagnosis\n    ...',
  },
];

export const documents = {
  overview: {
    eyebrow: 'doc.overview.eyebrow', title: 'doc.overview.title',
    blocks: [
      { type: 'p', key: 'doc.overview.p1' },
      { type: 'callout', key: 'doc.overview.callout' },
      { type: 'h3', key: 'doc.overview.h2' },
      { type: 'ul', items: ['doc.overview.li1', 'doc.overview.li2', 'doc.overview.li3', 'doc.overview.li4', 'doc.overview.li5'] },
      { type: 'h3', key: 'doc.overview.h3' },
      { type: 'p', key: 'doc.overview.p2' },
    ],
  },
  quickstart: {
    eyebrow: 'doc.quickstart.eyebrow', title: 'doc.quickstart.title',
    blocks: [
      { type: 'p', key: 'doc.quickstart.p1' },
      { type: 'ol', items: ['doc.quickstart.li1', 'doc.quickstart.li2', 'doc.quickstart.li3', 'doc.quickstart.li4', 'doc.quickstart.li5'] },
      { type: 'h3', key: 'doc.quickstart.h2' },
      { type: 'code', code: '# Reference Python quick start — hardware required\npython -m venv .venv\nsource .venv/bin/activate       # Windows: .venv\\Scripts\\activate\npip install -r requirements.txt\npython examples/eeg_to_led/run_demo.py --config config/sensors.yaml' },
      { type: 'callout', key: 'doc.quickstart.callout' },
      { type: 'p', key: 'doc.quickstart.p2' },
    ],
  },
  api: {
    eyebrow: 'doc.api.eyebrow', title: 'doc.api.title',
    blocks: [
      { type: 'p', key: 'doc.api.p1' },
      { type: 'h3', key: 'doc.api.h2' },
      { type: 'code', code: 'class BaseSensor(ABC):\n    @abstractmethod\n    async def connect(self) -> None: ...\n    @abstractmethod\n    async def read(self) -> SignalPacket: ...\n    @abstractmethod\n    async def close(self) -> None: ...' },
      { type: 'h3', key: 'doc.api.h3' },
      { type: 'ul', items: ['doc.api.li1', 'doc.api.li2', 'doc.api.li3', 'doc.api.li4'] },
      { type: 'p', key: 'doc.api.p2' },
    ],
  },
  scaffold: {
    eyebrow: 'doc.scaffold.eyebrow', title: 'doc.scaffold.title',
    blocks: [
      { type: 'p', key: 'doc.scaffold.p1' },
      { type: 'callout', key: 'doc.scaffold.callout' },
      { type: 'h3', key: 'doc.scaffold.h2' },
      { type: 'ul', items: ['doc.scaffold.li1', 'doc.scaffold.li2', 'doc.scaffold.li3', 'doc.scaffold.li4'] },
      { type: 'h3', key: 'doc.scaffold.h3' },
      { type: 'p', key: 'doc.scaffold.p2' },
    ],
  },
  esp32: {
    eyebrow: 'doc.esp32.eyebrow', title: 'doc.esp32.title',
    blocks: [
      { type: 'p', key: 'doc.esp32.p1' },
      { type: 'callout', key: 'doc.esp32.callout' },
      { type: 'h3', key: 'doc.esp32.h2' },
      { type: 'ul', items: ['doc.esp32.li1', 'doc.esp32.li2', 'doc.esp32.li3', 'doc.esp32.li4'] },
      { type: 'code', code: '# Arduino IDE: install ESP32 board core 3.x, PubSubClient 2.8+, ArduinoJson 7.x\n# Select an ESP32 board, paste the sketch, compile, then upload at 115200 baud\n# Required libraries are declared at the top of biobridge_esp32_node.ino' },
      { type: 'h3', key: 'doc.esp32.h3' },
      { type: 'p', key: 'doc.esp32.p2' },
      { type: 'code', code: 'biobridge/v1/telemetry/iq\nbiobridge/v1/semantic/tokens\nbiobridge/v1/control/cmd       (subscribed, QoS 0)\nbiobridge/v1/control/status    (acknowledgements)' },
      { type: 'h3', key: 'doc.esp32.h4' },
      { type: 'p', key: 'doc.esp32.p3' },
      { type: 'code', code: '{\n  "schema": "biobridge.v1.command",\n  "device_id": "ESP32_BIOBRIDGE_NODE_A1",\n  "request_id": "example-001",\n  "command": "PING",\n  "frame_hex": "AA55020400020ACD3E97"\n}\n\n# PING result while disarmed: status=OK, reason=PONG (no actuation)\n# SET_OUTPUT result: status=REJECTED, reason=DISARMED_SAFETY_GATE\n# STOP is accepted for neutral-state handling; it does not enable output.' },
      { type: 'p', key: 'doc.esp32.p4' },
      { type: 'callout', key: 'doc.esp32.callout2' },
    ],
  },
  ethics: {
    eyebrow: 'doc.ethics.eyebrow', title: 'doc.ethics.title',
    blocks: [
      { type: 'callout', key: 'doc.ethics.callout' },
      { type: 'h3', key: 'doc.ethics.h2' },
      { type: 'ul', items: ['doc.ethics.li1', 'doc.ethics.li2', 'doc.ethics.li3', 'doc.ethics.li4', 'doc.ethics.li5'] },
      { type: 'h3', key: 'doc.ethics.h3' },
      { type: 'p', key: 'doc.ethics.p2' },
      { type: 'ul', items: ['doc.ethics.li6', 'doc.ethics.li7', 'doc.ethics.li8'] },
    ],
  },
  contributing: {
    eyebrow: 'doc.contributing.eyebrow', title: 'doc.contributing.title',
    blocks: [
      { type: 'p', key: 'doc.contributing.p1' },
      { type: 'h3', key: 'doc.contributing.h2' },
      { type: 'p', key: 'doc.contributing.p2' },
      { type: 'h3', key: 'doc.contributing.h3' },
      { type: 'ol', items: ['doc.contributing.li1', 'doc.contributing.li2', 'doc.contributing.li3', 'doc.contributing.li4'] },
      { type: 'h3', key: 'doc.contributing.h4' },
      { type: 'ul', items: ['doc.contributing.li5', 'doc.contributing.li6', 'doc.contributing.li7'] },
      { type: 'callout', key: 'doc.contributing.callout' },
    ],
  },
};
