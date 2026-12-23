import json
import tempfile
import unittest
from pathlib import Path

from convert_cubed_core import convert_capture


class CubedCoreConversionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.capture_id = "capture-test"
        self.capture = self.root / "captures" / self.capture_id
        self.capture.mkdir(parents=True)
        (self.root / "dataset").mkdir()

        session = {
            "scramble": "R U R'",
            "solve_ms": 1000,
            "moves": [
                {"t_ms": 0, "move": "F"},
                {"t_ms": 350, "move": "U2"},
                {"t_ms": 800, "move": "L'"},
            ],
        }
        rights = {
            "record_id": "public-capture-test",
            "public_release": True,
            "terms_version": "cc-by-sa-4.0",
            "authorization": {
                "ml_research_authorized": True,
                "recorded_subjects_authorized": True,
                "rights_holder_authorized": True,
                "privacy_review_approved": True,
            },
        }
        (self.capture / "cube_session.json").write_text(json.dumps(session))
        (self.capture / "rights_record.json").write_text(json.dumps(rights))
        (self.capture / "video.mp4").write_bytes(b"test-video")
        manifest = {
            "captures": [{
                "capture_id": self.capture_id,
                "artifacts": [
                    {"role": "ble_session", "bytes": (self.capture / "cube_session.json").stat().st_size},
                    {"role": "rights_record", "bytes": (self.capture / "rights_record.json").stat().st_size},
                    {"role": "video", "bytes": 10, "media": {"width": 1080, "height": 1920, "frame_count": 4800, "measured_fps": {"numerator": 120, "denominator": 1}}, "public_license": "CC-BY-SA-4.0"},
                ],
            }]
        }
        self.manifest = self.root / "dataset" / "manifest.json"
        self.manifest.write_text(json.dumps(manifest))

    def refresh_manifest_artifact_size(self, role, path):
        manifest = json.loads(self.manifest.read_text())
        artifact = next(x for x in manifest["captures"][0]["artifacts"] if x["role"] == role)
        artifact["bytes"] = path.stat().st_size
        self.manifest.write_text(json.dumps(manifest))

    def tearDown(self):
        self.temp.cleanup()

    def test_converts_ble_moves_to_turnatlas_intervals(self):
        result = convert_capture(self.capture, self.manifest)
        self.assertEqual(result["fps"], 120)
        self.assertEqual(result["scramble"], "R U R'")
        self.assertIn("subject and ML-research authorization approved", result["consent"])
        self.assertEqual(result["moves"], [
            {"notation": "F", "start_ms": 0, "end_ms": 350, "source": "smart_cube", "verified": True},
            {"notation": "U2", "start_ms": 350, "end_ms": 800, "source": "smart_cube", "verified": True},
            {"notation": "L'", "start_ms": 800, "end_ms": 1000, "source": "smart_cube", "verified": True},
        ])

    def test_rejects_capture_without_ml_research_authorization(self):
        rights_path = self.capture / "rights_record.json"
        rights = json.loads(rights_path.read_text())
        rights["authorization"]["ml_research_authorized"] = False
        rights_path.write_text(json.dumps(rights))
        self.refresh_manifest_artifact_size("rights_record", rights_path)
        with self.assertRaisesRegex(ValueError, "does not authorize"):
            convert_capture(self.capture, self.manifest)

    def test_rejects_non_monotonic_move_timestamps(self):
        session_path = self.capture / "cube_session.json"
        session = json.loads(session_path.read_text())
        session["moves"][1]["t_ms"] = -1
        session_path.write_text(json.dumps(session))
        self.refresh_manifest_artifact_size("ble_session", session_path)
        with self.assertRaisesRegex(ValueError, "invalid or out-of-order"):
            convert_capture(self.capture, self.manifest)


if __name__ == "__main__":
    unittest.main()
