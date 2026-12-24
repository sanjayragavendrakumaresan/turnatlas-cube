# Reconstruction evaluation (measured 24 December 2026)

**Automatic reconstruction does not work yet.** No held-out solve video has been evaluated.

## Data

One labelled recording: the Cubed Core gtD1s demo clip (CC BY-SA 4.0), 48 s,
1080x1920 at 120 fps, one solver, one stickerless cube, 91 quarter turns with
smart-cube labels. Detector parameters were tuned on frames 0-2879 (0-24 s).
The second half is the same session, so it is **not** a held-out video.

## Face grids and sticker colours

| Measure | Tuned half | Untuned half |
| --- | --- | --- |
| Sampled frames with a face grid | 44.6% | 20.1% |
| Sticker accuracy on readable cells | 95.7% | 96.4% |
| Same readings against a wrong state (baseline) | not run | 50.7% |

Sampled every 12th frame. Accuracy takes the best of four in-plane rotations per
face, covers only grids with a readable centre, and skips frames within 6 frames
of a turn, so it is optimistic. Coverage counts all sampled frames.

## Moves (whole clip, 15 frames per second, scramble supplied)

| Measure | Result |
| --- | --- |
| Frames with a readable face | 29.1% |
| Moves committed / true moves | 5 / 91 |
| Matching within 0.5 s | 4 (precision 0.80, recall 0.044) |
| Correct notation prefix | 5 |
| Exact sequence | no |
| Median timestamp error of matches | 0.43 s |
| Stops committing | 4.1 s of 48 s |

Without a scramble the decoder abstains completely. Twelve random wrong
scrambles produced no committed moves. The decoder's outlier and fit thresholds
were chosen on this clip.

## Pose

A full orientation was measured in 0.6% of frames and was "lost" in 98.3%, too
few to compare with the gyroscope. The pose code passes synthetic tests only.
It is not shown in the app.

## What limits it

With every reading replaced by the true colour (same visible faces and timing),
the decoder follows the true states through 38 of 91 turns and loses the track
at 26.7 s. So there are two separate problems:

1. Readings: faces caught mid-turn mix two layers' positions.
2. Visibility: too many turns pass without a readable face.

## Reproduce

    pnpm install --frozen-lockfile
    scripts/vision/fetch_sample.sh          # needs ffmpeg
    D=research-data/gtd1
    pnpm exec tsx scripts/vision/eval-facelets.ts $D/clip.mp4 $D/truth.json 0 2880
    pnpm exec tsx scripts/vision/eval-facelets.ts $D/clip.mp4 $D/truth.json 2880 5804
    DUMP=$D/obs.json pnpm exec tsx scripts/vision/eval-reconstruction.ts $D/clip.mp4 $D/truth.json
    pnpm exec tsx scripts/vision/eval-oracle.ts $D/obs.json $D/truth.json

`pnpm test` runs the real-frame regression tests on three committed frames
(`test-fixtures/vision`). These guard against regressions; they do not measure
generalisation. The decoder tests use simulated observations.
