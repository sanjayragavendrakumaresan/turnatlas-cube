# Vision dataset intake

TurnAtlas reconstructs chronological moves performed in a video. A cube-photo dataset or object detector alone cannot train the complete move-reconstruction system.

## Best-matched public research corpus

- **Cubed Solve Captures (cubed-core/cubed-data-v1)** — https://huggingface.co/datasets/cubed-core/cubed-data-v1
- The dataset card describes 35 phone-video captures of a GAN 12 ui smart cube, portrait 1080×1920 H.264 at approximately 120 fps, paired with smart-cube BLE move logs, phone IMU data, and scramble information. The complete download is approximately 3.15 GB.
- The dataset is a small research corpus, not a broad multi-solver benchmark. It is highly specific to its recording setup; do not treat results on it as evidence of general camera/lighting/cube robustness.
- The dataset card declares CC BY-SA 4.0. The per-recording rights record and current dataset card are authoritative; inspect them before using or redistributing an individual clip.
- BLE logs are labels/reference evidence only. Never provide them to a camera-only inference run: doing so leaks the answer into the input.

## Secondary visual-only data

The Hugging Face dataset **Alabi-Ayobami/rubiks-cube-obb** (https://huggingface.co/datasets/Alabi-Ayobami/rubiks-cube-obb) contains 148 annotated cube images under an MIT dataset card. It may help prototype cube localization, but it is not solve video, has no chronological turn labels, and its five-image validation set is too small for a meaningful generalization claim.

Do not add other image datasets, model weights, or calibration files to this repository until their exact source, license, and provenance have been checked.

## Data needed from the project owner

Please start with 2–5 representative recordings (we can expand to 10–20 after validating the annotation workflow):

- Original, unedited camera video, ideally 120 fps; 60 fps is still useful for initial UI and timeline validation. Keep the entire cube visible, focused, and well lit.
- Exact scramble / verified starting state.
- Exact chronological move sequence, preferably from a smart-cube log. A carefully checked manual transcript is also useful.
- Approximate start/end time for each move if no smart-cube timestamps are available.
- Camera view (top-down, front, oblique), cube model, frame rate, and whether inspection/setup is included.
- Confirmation that the clip and labels may be used for local research and model evaluation. Avoid faces and unrelated bystanders.

These first samples validate data intake and expose failure modes; they are not enough to claim broad accuracy. Split by entire recording/session/solver, not adjacent frames. Hold out complete videos for evaluation.

## Annotation sidecar format

The report's **Import transcript JSON** action accepts a sidecar shaped like this:

```json
{
  "video": "solve-01.mp4",
  "fps": 120,
  "width": 1080,
  "height": 1920,
  "camera_view": "oblique",
  "puzzle": "3x3",
  "scramble": "R U R'",
  "moves": [
    {
      "notation": "F2",
      "start_ms": 1200,
      "end_ms": 1320,
      "source": "smart_cube",
      "verified": true
    }
  ],
  "consent": "Recorded by the contributor for local research."
}
```

Supported move sources are `smart_cube`, `manual`, and `other`. Each row needs one standard face turn, integer millisecond timestamps, and a boolean `verified` field. Unverified annotations remain visible but are not applied to the 3D replay until a person labels them. The filename is shown as a pairing warning only; this importer does not prove that the sidecar belongs to the selected video.

Do not place private recordings, derived frames, BLE logs, or labels in the public repo by default. Keep research data in a local, git-ignored directory.
