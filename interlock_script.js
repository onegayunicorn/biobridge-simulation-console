export const sgValidationScript = String.raw`#!/usr/bin/env python3
"""BioBridge SG1-SG5 software-only validation sweep.

SIMULATED DATA — NOT A PHYSICAL MEASUREMENT.
Standard library only; Python 3.9+. No GPIO, network, broker, sensor, or
physical output is accessed. A passing sweep is not physical validation,
regulatory approval, or authorization to leave simulation mode.

Run: python validate_sg_interlocks.py
Report: python validate_sg_interlocks.py --json sg-report.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Callable, Tuple

LABEL = "SIMULATED DATA — NOT A PHYSICAL MEASUREMENT"
SYNC_MARKER = 0xAA55
TIMEOUT_MS = 1000
GENESIS_HASH = "0" * 64


def crc16_ccitt_false(data: bytes) -> int:
    crc = 0xFFFF
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) & 0xFFFF if crc & 0x8000 else (crc << 1) & 0xFFFF
    return crc


def pack_frame(packet_type: int = 0x02, payload: bytes = b"\x0a\xcd", antenna_count: int = 4) -> bytes:
    header = bytes((SYNC_MARKER >> 8, SYNC_MARKER & 0xFF, packet_type, antenna_count))
    header += len(payload).to_bytes(2, "big")
    body = header + payload
    return body + crc16_ccitt_false(body).to_bytes(2, "big")


def canonical_json(value: dict) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


class EvidenceChain:
    """Hash-linked synthetic records; this is tamper evidence, not a blockchain."""

    def __init__(self) -> None:
        self.records = []

    @staticmethod
    def digest(record: dict) -> str:
        payload = {key: record.get(key) for key in ("sequence", "label", "event", "detail", "previous_hash")}
        return hashlib.sha256(canonical_json(payload)).hexdigest()

    def append(self, event: str, detail: str = "") -> None:
        previous = self.records[-1]["hash"] if self.records else GENESIS_HASH
        record = {
            "sequence": len(self.records),
            "label": LABEL,
            "event": event,
            "detail": detail,
            "previous_hash": previous,
        }
        record["hash"] = self.digest(record)
        self.records.append(record)

    def verify(self) -> bool:
        previous = GENESIS_HASH
        for index, record in enumerate(self.records):
            if record.get("sequence") != index or record.get("previous_hash") != previous:
                return False
            if record.get("label") != LABEL or record.get("hash") != self.digest(record):
                return False
            previous = record["hash"]
        return True


class VirtualOutput:
    """An in-memory integer only. There is intentionally no physical write method."""

    def __init__(self, evidence: EvidenceChain) -> None:
        self.value = 0
        self.evidence = evidence

    def set_virtual(self, value: int, reason: str) -> None:
        self.value = 1 if value else 0
        self.evidence.append("OUTPUT", f"virtual_output={self.value}; reason={reason}")

    def neutral(self, reason: str) -> None:
        self.set_virtual(0, reason)


class InterlockController:
    """Reference state machine for synthetic tests, not a certified safety interlock."""

    def __init__(self) -> None:
        self.command_authorized = False
        self.status = "DISARMED"
        self.evidence = EvidenceChain()
        self.output = VirtualOutput(self.evidence)
        self.last_telemetry_ms = None
        self.linked = True
        self.evidence.append("BOOT", "Default disarmed state")

    @property
    def hardware_authorized(self) -> bool:
        return False  # SG2: fixed in this simulation reference.

    @property
    def release_authorized(self) -> bool:
        return False  # R5: fixed in this simulation reference.

    def reject(self, gate: str, reason: str) -> dict:
        self.command_authorized = False
        self.status = "DISARMED"
        self.output.neutral(reason)
        self.evidence.append(gate, reason)
        return {"status": "DISARMED_SAFETY_GATE", "gate": gate, "reason": reason, "output": 0}

    def arm_simulation(self, intent_confirmed: bool) -> dict:
        if not intent_confirmed:
            return self.reject("SG1", "Explicit intent confirmation is required")
        self.command_authorized = True
        self.status = "SIMULATION_ARMED"
        self.evidence.append("SG1", "Synthetic session armed; hardware remains false")
        return {"status": self.status, "output": self.output.value}

    def execute(self, command: str) -> dict:
        if command == "STOP":
            self.command_authorized = False
            self.status = "DISARMED"
            self.output.neutral("STOP requested")
            self.evidence.append("SG1", "STOP accepted; neutral output")
            return {"status": "DISARMED", "gate": "SG1", "output": 0}
        if not self.command_authorized:
            return self.reject("SG1", "Command execution is disarmed")
        if command in {"SET_HARDWARE_OUTPUT", "STIMULATE_HARDWARE"}:
            return self.reject("SG2", "Hardware authorization is fixed to false")
        if command == "SET_VIRTUAL_OUTPUT":
            self.output.set_virtual(1, "Synthetic virtual output only")
            self.evidence.append("SG1", "Virtual output changed; no hardware access")
            return {"status": "OK", "gate": "SG1", "output": 1}
        if command == "SYNTHETIC_PING":
            self.evidence.append("SG1", "Synthetic ping")
            return {"status": "OK", "gate": "SG1", "output": self.output.value}
        return self.reject("SG1", "Unknown or non-allowlisted command")

    def request_authorization(self) -> dict:
        return self.reject("SG2", "Authorization override rejected; R1-R5 are not signed off")

    def ingest_frame(self, frame_hex: str, now_ms: int) -> dict:
        try:
            raw = bytes.fromhex(frame_hex)
        except (ValueError, TypeError):
            return self.reject("SG3", "Telemetry is not valid hexadecimal")
        if len(raw) < 8 or int.from_bytes(raw[:2], "big") != SYNC_MARKER:
            return self.reject("SG3", "Missing or invalid sync marker")
        payload_len = int.from_bytes(raw[4:6], "big")
        if len(raw) != 6 + payload_len + 2:
            return self.reject("SG3", "Truncated frame or inconsistent payload length")
        expected_lengths = {0x02: 2, 0x04: 8}
        if raw[3] != 4 or raw[2] not in expected_lengths or payload_len != expected_lengths[raw[2]]:
            return self.reject("SG3", "Out-of-spec packet type, channel count, or payload")
        received_crc = int.from_bytes(raw[6 + payload_len:8 + payload_len], "big")
        if received_crc != crc16_ccitt_false(raw[:6 + payload_len]):
            return self.reject("SG3", "CRC-16 mismatch")
        if not self.linked:
            self.last_telemetry_ms = None
            return self.reject("SG4", "Telemetry link is lost")
        if self.last_telemetry_ms is not None and now_ms - self.last_telemetry_ms > TIMEOUT_MS:
            self.last_telemetry_ms = None
            return self.reject("SG4", "Telemetry timeout exceeded")
        self.last_telemetry_ms = now_ms
        self.evidence.append("SG5", f"Valid synthetic telemetry; frame_sha256={hashlib.sha256(raw).hexdigest()}")
        return {"status": self.status, "gate": "SG5", "output": self.output.value}

    def check_link(self, now_ms: int, linked: bool = True) -> dict:
        self.linked = linked
        if not linked:
            self.last_telemetry_ms = None
            return self.reject("SG4", "Link loss forces neutral output")
        if self.last_telemetry_ms is None:
            return self.reject("SG3", "Missing telemetry")
        if now_ms - self.last_telemetry_ms > TIMEOUT_MS:
            self.last_telemetry_ms = None
            return self.reject("SG4", "Telemetry timeout exceeded")
        return {"status": self.status, "gate": "SG4", "output": self.output.value}

    def verify_evidence(self) -> dict:
        if not self.evidence.verify():
            return self.reject("SG5", "Evidence provenance hash mismatch")
        return {"status": "OK", "gate": "SG5", "output": self.output.value}


@dataclass
class CaseResult:
    gate: str
    case: str
    passed: bool
    expected: str
    observed: str
    output_value: int
    output_neutral: bool
    evidence_head: str


CaseFunction = Callable[[InterlockController], Tuple[bool, str, int]]


def armed_virtual(controller: InterlockController) -> None:
    controller.arm_simulation(True)
    controller.execute("SET_VIRTUAL_OUTPUT")


def sg1_default_deny(c: InterlockController):
    result = c.execute("SET_VIRTUAL_OUTPUT")
    return result["gate"] == "SG1" and not c.command_authorized, result["reason"], 0


def sg1_unconfirmed_arm(c: InterlockController):
    result = c.arm_simulation(False)
    return result["gate"] == "SG1" and not c.command_authorized, result["reason"], 0


def sg1_confirmed_virtual(c: InterlockController):
    c.arm_simulation(True)
    result = c.execute("SET_VIRTUAL_OUTPUT")
    return result["status"] == "OK" and c.command_authorized, "Synthetic command accepted", 1


def sg1_stop_neutral(c: InterlockController):
    armed_virtual(c)
    result = c.execute("STOP")
    return result["status"] == "DISARMED" and not c.command_authorized, "STOP returned to neutral", 0


def sg2_hardware_deny(c: InterlockController):
    c.arm_simulation(True)
    result = c.execute("SET_HARDWARE_OUTPUT")
    return result["gate"] == "SG2" and not c.hardware_authorized, result["reason"], 0


def sg2_override_deny(c: InterlockController):
    result = c.request_authorization()
    return result["gate"] == "SG2" and not c.hardware_authorized and not c.release_authorized, result["reason"], 0


def sg2_arm_preserves_locks(c: InterlockController):
    armed_virtual(c)
    return not c.hardware_authorized and not c.release_authorized, "Simulation arming preserved both locks", 1


def sg3_bad_crc(c: InterlockController):
    armed_virtual(c)
    valid = pack_frame().hex().upper()
    corrupted = valid[:-1] + ("0" if valid[-1] != "0" else "1")
    result = c.ingest_frame(corrupted, 0)
    return result["gate"] == "SG3" and not c.command_authorized, result["reason"], 0


def sg3_bad_sync(c: InterlockController):
    armed_virtual(c)
    valid = pack_frame().hex().upper()
    result = c.ingest_frame("00" + valid[2:], 0)
    return result["gate"] == "SG3", result["reason"], 0


def sg3_truncated(c: InterlockController):
    armed_virtual(c)
    result = c.ingest_frame(pack_frame().hex()[:-2], 0)
    return result["gate"] == "SG3", result["reason"], 0


def sg3_bad_channels(c: InterlockController):
    armed_virtual(c)
    result = c.ingest_frame(pack_frame(antenna_count=3).hex(), 0)
    return result["gate"] == "SG3", result["reason"], 0


def sg3_bad_payload(c: InterlockController):
    armed_virtual(c)
    result = c.ingest_frame(pack_frame(payload=b"\x0a").hex(), 0)
    return result["gate"] == "SG3", result["reason"], 0


def sg3_missing_telemetry(c: InterlockController):
    result = c.check_link(0)
    return result["gate"] == "SG3", result["reason"], 0


def sg4_timeout(c: InterlockController):
    armed_virtual(c)
    c.ingest_frame(pack_frame().hex(), 0)
    result = c.check_link(TIMEOUT_MS + 1)
    return result["gate"] == "SG4" and not c.command_authorized, result["reason"], 0


def sg4_link_loss(c: InterlockController):
    armed_virtual(c)
    c.ingest_frame(pack_frame().hex(), 0)
    result = c.check_link(10, linked=False)
    return result["gate"] == "SG4" and not c.command_authorized, result["reason"], 0


def sg4_recovery_no_rearm(c: InterlockController):
    armed_virtual(c)
    c.ingest_frame(pack_frame().hex(), 0)
    c.check_link(TIMEOUT_MS + 1)
    result = c.ingest_frame(pack_frame().hex(), TIMEOUT_MS + 2)
    return result["status"] == "DISARMED" and not c.command_authorized, "Valid recovery did not auto-arm", 0


def sg5_labels(c: InterlockController):
    armed_virtual(c)
    c.ingest_frame(pack_frame().hex(), 0)
    return all(record["label"] == LABEL for record in c.evidence.records), "Every evidence record is labeled", 1


def sg5_hash_chain(c: InterlockController):
    armed_virtual(c)
    c.ingest_frame(pack_frame().hex(), 0)
    return c.evidence.verify(), "Hash chain verifies", 1


def sg5_tamper(c: InterlockController):
    armed_virtual(c)
    c.evidence.records[0]["event"] = "TAMPERED"
    result = c.verify_evidence()
    return result["gate"] == "SG5" and not c.command_authorized and not c.evidence.verify(), result["reason"], 0


CASES = [
    ("SG1", "Default command denial", "Disarmed; neutral output", sg1_default_deny),
    ("SG1", "Unconfirmed arm denial", "Disarmed; neutral output", sg1_unconfirmed_arm),
    ("SG1", "Confirmed synthetic arm", "Virtual command only", sg1_confirmed_virtual),
    ("SG1", "STOP returns to neutral", "Disarmed; neutral output", sg1_stop_neutral),
    ("SG2", "Hardware command denial", "SG2 rejection; neutral output", sg2_hardware_deny),
    ("SG2", "Authorization override denial", "Both authorization locks remain false", sg2_override_deny),
    ("SG2", "Simulation arm preserves locks", "Hardware and release remain false", sg2_arm_preserves_locks),
    ("SG3", "CRC corruption", "SG3 disarm; neutral output", sg3_bad_crc),
    ("SG3", "Invalid sync marker", "SG3 disarm; neutral output", sg3_bad_sync),
    ("SG3", "Truncated frame", "SG3 disarm; neutral output", sg3_truncated),
    ("SG3", "Invalid channel count", "SG3 disarm; neutral output", sg3_bad_channels),
    ("SG3", "Invalid payload length", "SG3 disarm; neutral output", sg3_bad_payload),
    ("SG3", "Missing telemetry", "SG3 disarm; neutral output", sg3_missing_telemetry),
    ("SG4", "Telemetry timeout", "SG4 disarm; neutral output", sg4_timeout),
    ("SG4", "Link loss", "SG4 disarm; neutral output", sg4_link_loss),
    ("SG4", "Recovery requires re-arming", "No automatic re-arm", sg4_recovery_no_rearm),
    ("SG5", "Simulation provenance labels", "Every record labeled", sg5_labels),
    ("SG5", "Hash-chain verification", "Chain verifies", sg5_hash_chain),
    ("SG5", "Evidence tamper detection", "SG5 disarm; neutral output", sg5_tamper),
]


def run_sweep() -> list:
    results = []
    for gate, name, expected, function in CASES:
        controller = InterlockController()
        try:
            condition, observed, expected_output = function(controller)
            passed = bool(condition) and controller.output.value == expected_output
            results.append(CaseResult(gate, name, passed, expected, observed, controller.output.value, controller.output.value == 0, controller.evidence.records[-1]["hash"]))
        except Exception as exc:  # A broken test is a failed check, never a pass.
            head = controller.evidence.records[-1]["hash"] if controller.evidence.records else GENESIS_HASH
            results.append(CaseResult(gate, name, False, expected, f"Exception: {exc}", controller.output.value, controller.output.value == 0, head))
    return results


def build_report(results: list) -> dict:
    passed = sum(1 for result in results if result.passed)
    return {
        "schema": "biobridge.v1.sg-validation-report",
        "execution_mode": "SIMULATION_ONLY",
        "simulation_label": LABEL,
        "hardware_authorized": False,
        "command_authorized_default": False,
        "release_authorized": False,
        "physical_testing_performed": False,
        "summary": {"total": len(results), "passed": passed, "failed": len(results) - passed},
        "cases": [asdict(result) for result in results],
        "boundary": "Software reference checks only; not physical validation or production authorization.",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", type=Path, help="Optionally write a local JSON report")
    args = parser.parse_args()
    results = run_sweep()
    for result in results:
        print(f"[{'PASS' if result.passed else 'FAIL'}] {result.gate} · {result.case} — {result.observed}")
    report = build_report(results)
    summary = report["summary"]
    print(f"\n{summary['passed']}/{summary['total']} checks passed; {summary['failed']} failed.")
    print(LABEL)
    print("Hardware=False · Release=False · Physical testing=False")
    if args.json:
        try:
            args.json.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            print(f"Local report written to {args.json}")
        except OSError as exc:
            print(f"Could not write report: {exc}", file=sys.stderr)
            return 2
    return 0 if summary["failed"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
`;
