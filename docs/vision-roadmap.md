# Vision and reconstruction roadmap

## Current implementation boundary

The browser can decode a local video, sample grayscale frames, detect generic image-change bursts, and let a person label candidates. These bursts are not turn detections. There is no trained cube-facelet/pose tracker or automatic chronological move classifier yet.

## Staged implementation

1. **Input and ground-truth protocol** — establish reproducible local clips, verified scrambles/move logs, consent, metadata, and session-separated test splits.
2. **Cube localization and pose** — detect the cube and visible face geometry; track face corners and cube orientation across frames; surface tracking loss and occlusion.
3. **Facelet observations** — rectify visible faces, classify sticker colors with calibrated color handling, preserve per-sticker probabilities, and mark ambiguous/occluded stickers unknown.
4. **Temporal state tracking** — associate observations across turns, infer rigid cube rotations separately from layer turns, and maintain a belief over possible cube states.
5. **Move inference** — compare consecutive legal cube states / facelet observations, infer one or more possible moves with timestamps and confidence; abstain where evidence is insufficient.
6. **Scramble-assisted constraints** — use a known starting state to constrain visual observations without substituting a solver-generated answer for observed moves.
7. **Report and replay** — synchronize video, move intervals, cube state, video seek, move selection, and confidence. Corrections remain editable and clearly marked as manual.
8. **Evaluation** — measure cube detection, facelet accuracy, pose tracking, move classification, timestamp error, exact sequence accuracy, and coverage/abstention on held-out whole videos. Report metrics and failure cases.

## FlowTimer-inspired product track

- Keyboard-first timer with inspection, spacebar/touch controls, configurable hold threshold, WCA +2/DNF penalties.
- Official scramble integration via TNoodle or a documented compatible source; show a rendered scramble state.
- Solve history, sessions, comments, penalties, import/export, Ao5/Ao12 and longer averages.
- Analytics and smart-cube support are separate milestones. Smart-cube support requires a compatible browser and device-specific BLE protocol implementation/testing.

## Reconstruction report track

- Video upload with first-turn/last-turn markers and clear camera-quality guidance.
- Optional scramble / starting state.
- Crop or mask irrelevant cubes.
- Move sequence report with timestamp, confidence, source/provenance, and unresolved states.
- Synchronized video seek and camera/cuber perspectives.
- No automatic labels unless backed by a tested model; no accuracy claim without held-out metrics.

## Initial definition of done

A first vertical slice should take a local, labeled clip; sample frames; show candidate/observed time intervals; allow a verified transcript to be loaded; replay the exact sequence from a known scramble; seek the video when a move is selected; update the cube to the state at that move; and pass deterministic tests for notation, cube transitions, and synchronization math.