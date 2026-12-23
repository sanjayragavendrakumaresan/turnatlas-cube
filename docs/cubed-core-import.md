# Importing Cubed Core captures into TurnAtlas

TurnAtlas's Report page accepts a transcript sidecar JSON. Cubed Core stores its BLE ground truth in `cube_session.json`, so the adapter in `scripts/convert_cubed_core.py` converts one capture into the existing sidecar format without copying dataset videos or labels into this repository.

## Convert a capture

From the root of an extracted `cubed-data-v1` dataset:

```bash
python3 /path/to/turnatlas-cube/scripts/convert_cubed_core.py \
  captures/<capture_id> \
  --manifest dataset/manifest.json \
  --output captures/<capture_id>/turnatlas-annotation.json
```

The converter:

- Matches the capture ID against `dataset/manifest.json`.
- Checks the capture rights record for public-release, subject, privacy-review, and ML-research authorization.
- Checks the manifest file sizes and SHA-256 digests for the BLE session and rights record, and checks the video file size.
- Reads dimensions and measured frame rate from the manifest rather than guessing them.
- Validates the scramble, each single-turn move, and the chronological BLE timestamps.
- Marks the BLE source as `smart_cube` and its labels as verified for replay.
- Writes the sidecar beside the source video by default.

## Timestamp semantics

A BLE `t_ms` is treated as the time at which the cube state changes. For display, a move's interval ends at the next move timestamp; the final visible move ends at the end of the video (or `solve_ms`, whichever comes first). These are **state/replay intervals**, not measured physical turn durations. Some BLE events may fall after the video ends; those trailing events are omitted and reported by the converter rather than assigned invalid video timestamps.

## Use it in the app

1. Open TurnAtlas and upload that capture's `video.mp4` on the Upload page.
2. Open the Report page.
3. Choose **Import transcript JSON** and select `turnatlas-annotation.json`.
4. Scrub the video. The replay uses the imported verified BLE moves up to the playhead.

The BLE labels are evaluation ground truth. They must not be supplied to any camera-only prediction function when measuring visual recognition accuracy; doing so would leak the answer.

## Tests

Run the converter's dependency-free unit tests with:

```bash
python3 -m unittest discover -s scripts -p 'test_*.py' -v
```

No dataset recordings, generated sidecars, or model weights belong in the source repository. Keep them in a local research-data directory.
