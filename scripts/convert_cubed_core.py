#!/usr/bin/env python3
"""Convert one Cubed Core capture into a TurnAtlas transcript sidecar.

The BLE timestamps are treated as state-change times. Each move's displayed
interval ends at the next move timestamp (or the video/solve end for the final
visible move); this is a replay interval, not a physical turn duration.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
from typing import Any

FACES = {"U", "D", "L", "R", "F", "B"}


def load_json(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"Cannot read valid JSON from {path}: {exc}") from exc
    if not isinstance(value, dict):
        raise ValueError(f"Expected a JSON object in {path}")
    return value


def validate_notation(value: Any, label: str) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{label} must be a string")
    tokens = value.split()
    if any(len(token) not in (1, 2) or token[0] not in FACES or (len(token) == 2 and token[1] not in ("2", "'")) for token in tokens):
        raise ValueError(f"{label} contains unsupported 3x3 move notation: {value!r}")
    return " ".join(tokens)


def artifact_for(record: dict[str, Any], role: str) -> dict[str, Any]:
    matches = [item for item in record.get("artifacts", []) if isinstance(item, dict) and item.get("role") == role]
    if not matches:
        raise ValueError(f"Manifest has no {role!r} artifact for this capture")
    return matches[0]


def verify_artifact(path: Path, artifact: dict[str, Any], *, check_hash: bool = True) -> None:
    if not path.is_file():
        raise ValueError(f"Required dataset file is missing: {path}")
    expected_bytes = artifact.get("bytes")
    if isinstance(expected_bytes, int) and path.stat().st_size != expected_bytes:
        raise ValueError(f"File size mismatch for {path}: expected {expected_bytes}, got {path.stat().st_size}")
    expected_hash = artifact.get("sha256")
    if check_hash and isinstance(expected_hash, str):
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != expected_hash:
            raise ValueError(f"SHA-256 mismatch for {path}")


def convert_capture(capture_dir: Path, manifest_path: Path | None = None) -> dict[str, Any]:
    capture_dir = capture_dir.resolve()
    capture_id = capture_dir.name
    if manifest_path is None:
        manifest_path = capture_dir.parent.parent / "dataset" / "manifest.json"
    manifest = load_json(manifest_path)

    records = [item for item in manifest.get("captures", []) if isinstance(item, dict) and item.get("capture_id") == capture_id]
    if len(records) != 1:
        raise ValueError(f"Expected exactly one manifest record for capture {capture_id}; found {len(records)}")
    record = records[0]

    rights_path = capture_dir / "rights_record.json"
    rights_artifact = artifact_for(record, "rights_record")
    verify_artifact(rights_path, rights_artifact)
    rights = load_json(rights_path)
    authorization = rights.get("authorization")
    required_authorizations = ("ml_research_authorized", "recorded_subjects_authorized", "rights_holder_authorized", "privacy_review_approved")
    if (
        rights.get("public_release") is not True
        or not isinstance(authorization, dict)
        or any(authorization.get(key) is not True for key in required_authorizations)
    ):
        raise ValueError("Capture rights record does not authorize public release, subject use, and ML research")

    session_path = capture_dir / "cube_session.json"
    session_artifact = artifact_for(record, "ble_session")
    verify_artifact(session_path, session_artifact)
    session = load_json(session_path)

    video_artifact = artifact_for(record, "video")
    video_path = capture_dir / "video.mp4"
    verify_artifact(video_path, video_artifact, check_hash=False)
    media = video_artifact.get("media")
    if not isinstance(media, dict):
        raise ValueError("Manifest video artifact is missing media metadata")
    width, height = media.get("width"), media.get("height")
    frame_count = media.get("frame_count")
    fps_data = media.get("measured_fps")
    if not isinstance(width, int) or not isinstance(height, int) or not isinstance(frame_count, int) or frame_count <= 0 or not isinstance(fps_data, dict):
        raise ValueError("Manifest video dimensions, frame count, or measured frame rate are invalid")
    numerator, denominator = fps_data.get("numerator"), fps_data.get("denominator")
    if not isinstance(numerator, (int, float)) or not isinstance(denominator, (int, float)) or denominator <= 0:
        raise ValueError("Manifest measured frame rate is invalid")
    fps = numerator / denominator
    if not math.isfinite(fps) or fps <= 0:
        raise ValueError("Manifest measured frame rate must be positive")
    video_end_ms = math.floor(frame_count / fps * 1000)

    scramble = validate_notation(session.get("scramble", ""), "scramble")
    raw_moves = session.get("moves")
    solve_ms = session.get("solve_ms")
    if not isinstance(raw_moves, list) or not raw_moves:
        raise ValueError("BLE session must contain at least one move")
    if not isinstance(solve_ms, int) or solve_ms <= 0:
        raise ValueError("BLE session solve_ms must be a positive integer")

    moves: list[dict[str, Any]] = []
    validated: list[tuple[int, str]] = []
    previous_time = -1
    for index, entry in enumerate(raw_moves):
        if not isinstance(entry, dict):
            raise ValueError(f"BLE move {index + 1} must be an object")
        timestamp = entry.get("t_ms")
        if not isinstance(timestamp, int) or timestamp < 0 or timestamp < previous_time or timestamp > solve_ms:
            raise ValueError(f"BLE move {index + 1} has an invalid or out-of-order t_ms")
        notation = validate_notation(entry.get("move"), f"BLE move {index + 1}")
        if len(notation.split()) != 1:
            raise ValueError(f"BLE move {index + 1} must contain exactly one face turn")
        validated.append((timestamp, notation))
        previous_time = timestamp

    visible_moves = [(timestamp, notation) for timestamp, notation in validated if timestamp <= video_end_ms]
    if not visible_moves:
        raise ValueError("No BLE moves fall within the source video's duration")
    omitted_moves = len(validated) - len(visible_moves)
    for index, (timestamp, notation) in enumerate(visible_moves):
        next_time = visible_moves[index + 1][0] if index + 1 < len(visible_moves) else min(solve_ms, video_end_ms)
        moves.append({
            "notation": notation,
            "start_ms": timestamp,
            "end_ms": next_time,
            "source": "smart_cube",
            "verified": True,
        })

    license_id = video_artifact.get("public_license") or rights.get("terms_version") or "See capture rights record"
    return {
        "video": video_path.name,
        "fps": round(fps, 6),
        "width": width,
        "height": height,
        "camera_view": "dataset-provided",
        "puzzle": "3x3",
        "scramble": scramble,
        "moves": moves,
        "consent": f"Source rights verified: Cubed Core capture {capture_id}; rights record {rights.get('record_id', 'unknown')}; subject and ML-research authorization approved; license {license_id}.",
        "source_note": f"{omitted_moves} trailing BLE move(s) outside the video duration were omitted." if omitted_moves else "All BLE moves fall within the video duration.",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("capture_dir", type=Path, help="Path to captures/<capture_id>")
    parser.add_argument("--manifest", type=Path, help="Path to dataset/manifest.json (auto-detected by default)")
    parser.add_argument("--output", type=Path, help="Output JSON path (defaults beside video.mp4)")
    args = parser.parse_args()

    try:
        sidecar = convert_capture(args.capture_dir, args.manifest)
        output = args.output or (args.capture_dir / "turnatlas-annotation.json")
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(sidecar, indent=2) + "\n", encoding="utf-8")
    except (OSError, ValueError) as exc:
        parser.error(str(exc))

    print(f"Created {output}")
    print(f"Video: {sidecar['video']} ({sidecar['width']}x{sidecar['height']} @ {sidecar['fps']} fps)")
    print(f"Moves: {len(sidecar['moves'])}; scramble: {len(sidecar['scramble'].split())} turns")
    print(sidecar["source_note"])
    print("Intervals represent replay state between BLE move timestamps, not physical turn durations.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
