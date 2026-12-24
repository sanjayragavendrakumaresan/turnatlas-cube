# Claude Code Handoff — TurnAtlas Cube

Read this file before changing code. It records the verified state of the project and the actual boundary between working features and research placeholders.

## Project goal

TurnAtlas Cube is intended to reconstruct a 3×3 Rubik's Cube solve from **one ordinary video upload**. The user has a non-smart cube; do not require a BLE device, smart-cube log, transcript JSON, or sidecar annotation from the end user. The long-term goal is to estimate cube pose and visible facelets over time, infer legal turns with timestamps/confidence, and replay the result in 3D.

## Verified repository state

- Repository: `sanjayragavendrakumaresan/turnatlas-cube`
- Default branch: `main`
- Current baseline commit when this handoff was written: `60e34c0110efc5c8bfa6237840227f6107b801d8`
- CI for that merge commit passed: https://github.com/sanjayragavendrakumaresan/turnatlas-cube/actions/runs/51249089586
- The latest segmentation change keeps connected components separated by colour class. A synthetic regression test verifies five adjacent, differently coloured patches remain five candidates.
- The Cubed Core converter exists at `scripts/convert_cubed_core.py`; it is for research/dataset evaluation and is not part of the end-user upload flow.

## What actually works today

1. The browser accepts a local video and decodes/samples it in the browser.
2. `client/src/vision/motion.ts` detects generic frame-to-frame image-change bursts.
3. `client/src/vision/stickers.ts` heuristically finds compact saturated colour patches and proposes a coarse region by clustering nearby patches.
4. The report displays the source video, patch overlays, provisional region, and generic motion candidates.
5. A human can manually label motion candidates with standard face-turn notation, review them, and see the reviewed sequence replayed on a Three.js cube.
6. Cube notation/state transitions, timestamped transcript validation, replay, and camera-orientation math have unit tests.

## What does NOT work yet — do not claim otherwise

- There is **no automatic Rubik's Cube face detector**.
- There is **no 3×3 facelet grid extraction or sticker-to-face assignment**.
- There is **no robust camera-relative cube pose/orientation estimator connected to the video pipeline**.
- There is **no automatic move classifier or video-only solve reconstruction**.
- A green region rectangle is only an ROI proposal. Coloured rectangles are colour blobs, not verified stickers.
- Motion bursts are not cube turns; hands, lighting, camera movement, and background changes can trigger them.
- The default 3D cube is a reference/solved state unless a verified scramble and reviewed move sequence are supplied.
- Synthetic unit tests passing does not establish performance on the user's real phone video.

The current UI intentionally says “not reconstructed yet” and labels motion candidates as not classified as moves. Preserve this honesty until a tested inference pipeline exists.

## Architecture map

- `client/src/vision/analyzeVideo.ts`: browser video decode, frame sampling, calls motion and colour heuristics.
- `client/src/vision/motion.ts` and `client/src/workers/motion.worker.ts`: generic image-change burst detection.
- `client/src/vision/stickers.ts`: HSV colour segmentation and provisional region grouping.
- `client/src/vision/stickers.test.ts`: synthetic segmentation and region-grouping tests.
- `client/src/pages/Upload.tsx`: upload and scan flow.
- `client/src/pages/Report.tsx`: video/report UI, overlays, manual move review, synchronized replay.
- `client/src/contexts/SolveSessionContext.tsx`: in-memory current scan state; it is not persisted after reload/navigation.
- `client/src/cube/cube.ts`: cube state, legal face turns, notation.
- `client/src/cube/orientation.ts`: orientation math helpers; not yet driven by visual observations.
- `client/src/cube/replay.ts`: replay from a scramble and reviewed timed moves.
- `client/src/components/CubeScene.tsx`: Three.js cube renderer.
- `client/src/cube/annotation.ts`: optional research transcript sidecar parser; not required from ordinary users.
- `docs/vision-roadmap.md`: staged roadmap.
- `docs/cubed-core-evaluation.md`: notes on evaluating the external Cubed Core research project and its separate source/data/model licenses.

## Highest-priority engineering plan

Do not jump straight from colour blobs to move labels. Build and validate each stage independently:

1. **Create a reproducible visual test set.** Use consented ordinary videos with varied hands, lighting, orientation, camera distance, and cube colours. Keep clips and labels out of Git unless their license explicitly permits redistribution. Record ground-truth frame timestamps and visible facelet labels separately.
2. **Cube localization and tracking.** Detect a plausible cube quadrilateral/three-face polyhedron, estimate corners/edges, track it frame-to-frame, handle brief occlusion, and expose confidence/tracking-loss states. Do not let arbitrary coloured background clusters become the ROI.
3. **Perspective rectification.** Estimate visible face planes and rectify each visible face to a canonical square. A cube can show two or three faces; do not assume a single front-facing 3×3 grid.
4. **Sticker sampling.** Sample sticker interiors rather than borders, black gaps, highlights, fingers, and reflections. Use per-video colour calibration/white balance and per-sticker probability distributions; support unknown/occluded stickers.
5. **Camera/cube orientation.** Distinguish rigid whole-cube rotation from a layer turn. Track face identity across frames; orientation cannot be inferred from colour patches alone without reliable geometry and face/centre identity.
6. **Temporal state and move inference.** Compare consecutive reliable facelet observations against legal cube states. Use the known scramble only as an initial-state constraint. Infer candidate legal turns and abstain when multiple states remain plausible.
7. **Replay integration.** Emit a versioned internal result format with timestamps, move notation, confidence, provenance, and abstentions. Keep manual corrections possible and visibly separate from model predictions.
8. **Evaluate on held-out whole videos.** Report cube-detection coverage, visible-sticker accuracy, pose stability, move precision/recall, exact-sequence accuracy, timestamp error, and abstention rate. Never tune and report on the same clips.

## Important data-leakage rule

If a dataset includes BLE/smart-cube move logs, those logs are **ground truth for training/evaluation only**. They must not be passed into the video-only inference path or used to create the output sequence for a supposedly ordinary-video solve. Keep train/validation/test splits separated by recording/session/person, not adjacent frames from the same clip.

## External Cubed Core research

The repository has `docs/cubed-core-evaluation.md`. Treat Cubed Core as a separate research baseline, not a drop-in dependency. Its source, dataset, and model artifacts have distinct licenses/terms. Do not copy source, weights, data, or annotations into this repository without checking the exact terms and preserving required notices. Evaluate it in an isolated environment first.

## Local development and verification

Requirements: Node.js and pnpm 10.18.0.

Windows PowerShell:

```powershell
git clone https://github.com/sanjayragavendrakumaresan/turnatlas-cube.git
cd turnatlas-cube
git switch main
git pull --ff-only
corepack pnpm --version
corepack pnpm install --frozen-lockfile
corepack pnpm check
corepack pnpm test
corepack pnpm build:static
corepack pnpm dev:static
```

If Corepack cannot provision pnpm, install the pinned version with `npm install -g pnpm@10.18.0`, then use `pnpm` in place of `corepack pnpm`.

Before every commit run:

```sh
pnpm check
pnpm test
pnpm build:static
```

## Working agreements for the takeover

- Work in `main` for this handoff unless the repository owner explicitly changes that preference. Do not create multiple parallel feature branches or fabricate commit history.
- Make small, meaningful commits. Never report a feature as implemented unless its code path is connected, tested, and demonstrated.
- First inspect the current code and git status; do not overwrite uncommitted user work.
- Do not add large dependencies or pretrained models without explaining browser/runtime cost, license, and deployment implications.
- Keep video processing local by default. Do not upload user footage to external services without explicit product consent.
- When the video evidence is insufficient, return an explicit unknown/abstain result instead of guessing a move.
- Preserve existing tests and add regression tests for every bug fix.
- End each work session with changed files, commit SHA, tests actually run, known limitations, and exact next steps.

## Immediate next task

Do not spend another iteration tweaking HSV thresholds blindly. Start by adding an inspectable, reproducible test fixture from a consented sample clip (or a small set of manually extracted frames with known sticker polygons). Then implement and evaluate cube geometry/face-plane localization independently of move inference. The current colour-blob clustering is not a sufficient foundation for automatic solve reconstruction.
