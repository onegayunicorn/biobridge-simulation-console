import { esp32Sketch } from './esp32_node.js';
import { sgValidationScript } from './interlock_script.js';

export const scaffoldTree = `BioBridge/
├── .gitignore                 # venv, caches, build artifacts
├── LICENSE                    # License for newly authored code
├── README.md                  # Overview, setup, quick start
├── CONTRIBUTING.md            # Review and test workflow
├── requirements.txt           # Python dependencies
├── setup.py                   # setuptools entry point
├── docs/
│   ├── architecture.md        # Manager, scheduler, event bus
│   └── ethics.md              # Consent, privacy, safety limits
├── config/
│   └── sensors.yaml           # Explicit driver enablement
├── examples/
│   ├── eeg_to_led/run_demo.py # Synthetic alpha-to-LED reference
│   └── emg_gesture_control/   # Mock gesture demo
├── src/
│   ├── core/                  # manager.py, logger.py, security.py
│   ├── sensors/               # base_sensor.py + vendor adapters
│   ├── devices/               # base_device.py + output adapters
│   └── utils/                 # DSP and signal-quality utilities
├── tests/                     # Mocked PyTest contract stubs
├── drivers/C++/ble_peripheral/ # Native reference skeleton
└── scripts/flash_arduino.sh   # Reviewed firmware helper`;

export const scaffoldReadme = `# BioBridge — simulation-first reference scaffold

> SIMULATED DATA — NOT A PHYSICAL MEASUREMENT.
> No hardware is authorized by this browser console.

BioBridge is a modular reference for non-invasive EEG, EMG, and heart-rate
research software. The Manager loads explicitly enabled drivers, the Scheduler
coordinates periodic work, and an Event Bus separates acquisition from output.

## Boundaries

- Research and education only; not a medical or diagnostic device.
- Human testing requires informed consent, institutional review, privacy
  assessment, qualified oversight, and compliance with local regulations.
- Invalid input and poor modeled quality fail closed to neutral output.
- Software checks are not physical validation or release approval.

## Reference installation

Python 3.11+ is suggested for a separate local project. Review every driver,
use synthetic fixtures in CI, and never include real recordings or secrets.

\`\`\`bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
python -m pytest
\`\`\`

## Quick start: synthetic EEG to virtual LED

The browser Signal lab is the runnable example. Select EEG, choose Stable,
acknowledge simulation consent, and start. Automatic mode compares a modeled
8–12 Hz feature with your threshold and displays 0x01 or 0x00 for a virtual LED.

A separate hardware quick start must be reviewed before use. It requires an
approved non-invasive sensor, an explicitly paired output device, allowlisted
characteristics, bounded payloads, independent safety review, and a tested
neutral-state disconnect path. This miniapp never executes those connections.

## Project map

See the Project scaffold documentation section for the annotated folder tree.
Core contracts live under src/core, sensor and device adapters at the edges,
and deterministic mocks under tests.

## Safety and logging

Consent is a startup prerequisite and is revocable. Persist the minimum data,
encrypt sensitive records, redact identifiers, bound log retention, and provide
a visible stop. Return every output to neutral on errors and shutdown.

## License and provenance

MIT is a suggestion for newly authored scaffold code only. Add the complete
license after reviewing authorship and third-party rights. No license for an
external repository is granted by this console.`;

export const scaffoldRequirements = `# Reviewed reference dependencies — versions must be pinned before release
numpy>=1.24
scipy>=1.10
PyYAML>=6.0
bleak>=0.21
pyserial>=3.5
cryptography>=41.0
paho-mqtt>=2.0
pytest>=8.0
pytest-asyncio>=0.23
# Add MNE or vendor SDKs only when a reviewed adapter requires them.`;

export const scaffoldConfig = `sensors:
  openbci:
    enabled: false             # Explicit opt-in only
    params:
      host: "127.0.0.1"
      port: 5000
  muse:
    enabled: false
  myo_emg:
    enabled: false
devices:
  arduino:
    enabled: false             # Neutral until separately armed
    params:
      address: "REPLACE_WITH_APPROVED_DEVICE"
thresholds:
  alpha: 50
  quality_floor: 0.40
  poor_windows_before_stop: 3
privacy:
  save_raw_signals: false
  redact_logs: true
mqtt:
  enabled: false               # No network transmission by default
  tls: true
  topic_tx: "bci/simulated/feature"
  topic_rx: "bci/simulated/command"`;

export const scaffoldContributing = `# Contributing to BioBridge

Use synthetic fixtures only. Never submit recordings, personal data,
credentials, or unredacted logs.

1. Open an issue with the driver contract, threat model, and test plan.
2. Keep the core independent from vendor-specific implementations.
3. Preserve explicit consent, neutral output, and fail-closed error paths.
4. Add mocked unit tests; human subjects are never a CI requirement.
5. Document limitations, data migration, logging, and accessibility changes.
6. Distinguish software test results from physical validation evidence.

License: MIT is only a suggestion for newly authored code. Confirm provenance
and third-party rights before adding or redistributing a license.`;

export const scaffoldFiles = {
  tree: { name: 'FOLDER_TREE.txt', content: scaffoldTree },
  readme: { name: 'README.md', content: scaffoldReadme },
  requirements: { name: 'requirements.txt', content: scaffoldRequirements },
  config: { name: 'sensors.yaml', content: scaffoldConfig },
  contributing: { name: 'CONTRIBUTING.md', content: scaffoldContributing },
  esp32: { name: 'biobridge_esp32_node.ino', content: esp32Sketch },
  interlocks: { name: 'validate_sg_interlocks.py', content: sgValidationScript },
};
