# Vision dataset intake

TurnAtlas reconstructs chronological moves performed in a video. A cube-photo dataset or cube detector alone is not sufficient for that task.

## Priority corpus for evaluation research

- **Cubed Solve Captures (cubed-core/cubed-data-v1)** — https://huggingface.co/datasets/cubed-core/cubed-data-v1
- The dataset card describes 35 self-recorded GAN 12 ui smart-cube captures, portrait 1080×1920 H.264 at approximately 120 fps, paired with BLE move logs, phone IMU samples, and replay-verified scramble records.
- The card describes this as a corpus rather than a benchmark; it does not assign train/validation/test splits.
- Before downloading or using it, verify the current dataset license, access terms, redistribution restrictions, file layout, and attribution requirements. Do not assume the repository MIT license covers external data.
- Smart-cube BLE moves are ground-truth labels for evaluation/training, not inputs to the camera-only model. Keep BLE/IMU fields out of model inputs when evaluating video-only reconstruction to avoid leakage.

## Secondary visual detection datasets

These can help bootstrap cube/face localization, but do not contain chronological move labels:

- **Alabi-Ayobami/rubiks-cube-obb** — 148 annotated images; MIT dataset card. Its validation set is extremely small and shares scenery with training, so it is not a robust generalization benchmark.
- **Roboflow rubiks-pose-2pat0** — 99 images, CC BY 4.0; cube keypoints.
- **Roboflow rubik-s-cube-faces** — face-detection imagery, CC BY 4.0 according to its public card.

Do not bundle model weights or copy assets until licenses and provenance have been verified independently.

## Data needed from the project owner

Please provide 10–20 representative solve clips initially, either recorded by you or clips you have permission to use:

- Original unedited camera video, preferably 50/60 fps or higher, with the cube fully visible.
- Exact scramble / verified initial state.
- Exact chronological move sequence from a smart-cube log if available, otherwise a carefully checked manual reconstruction.
- Camera view (top-down, front, oblique), puzzle type, cube model, frame rate, and whether inspection/setup are included.
- Confirmation that the clip and labels may be used for local research/model evaluation. Keep faces and unrelated bystanders out of frame.

These initial samples validate the pipeline and expose failure modes; they are not enough to claim broad accuracy. Split by recording/session/solver, not adjacent frames, to avoid leakage. Hold out complete videos for testing.

## Annotation format proposal

Use one JSON record per recording with `video` (relative path and SHA-256), `fps`, `width`, `height`, `camera_view`, `puzzle: 3x3`, optional `scramble`, chronological `moves` (`notation`, `start_ms`, `end_ms`, `source`, `verified`), `consent`, and an optional `split` (`train`, `validation`, `test`).

Do not place private recordings, derived frames, or labels in the public repo by default. Keep a local data directory ignored by Git.