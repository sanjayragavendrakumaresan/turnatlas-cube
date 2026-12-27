# Reconstruction evaluation (measured 24-25 December 2026)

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

## Grid placement is the main limit (26 December 2026)

Drawing the grids on failing frames shows that the colour-and-edge detector also
misplaces them, sliding a row or column onto fingers or a neighbouring face.
This corrects the earlier emphasis on the network's phantom grids.

`scripts/vision/eval-ceiling.ts` deletes wrong readings **using labels** before
decoding. It is a ceiling, not a result (share correct required: 0.85):

| Readings | As measured | Wrong grids deleted | Of those, on a true state |
| --- | --- | --- | --- |
| Colour only | 5 | 40 | 33 |
| With network | 0 | 63 | 58 |

The exact correct prefix is still only 5 in both ceiling runs at this threshold
(14 at 0.7), so these are not correct solves either.

Label-free fixes tried on this clip, none of which beat 5 committed moves:

- rejecting overlapping grids, and grids whose 3x3 window placement is ambiguous;
- network grids filtered by support, readable cells, purity or agreement with
  neighbouring frames (some settings only get back to 5);
- requiring the network to confirm each cell of a grid: strict settings make
  about 97% of remaining grids right but leave too few to decode;
- changing decoder settings one at a time. `minimumFit: -1.2` commits 64 to 86
  moves but also 332 to 524 across four wrong scrambles, so it invents moves.
  Do not loosen it.

## Face-centre votes (26 December 2026): did not help decoding

The network was given two more outputs, the offset from each sticker to the
centre of its face, and grid windows were placed by those votes. It was warm
started from the sticker-only model and trained for 10,000 more steps on
rendered cubes.

| Grids used | Right on tuned half | Moves committed |
| --- | --- | --- |
| Colour only (the app) | 128 of 141 | 5 |
| Colour, minus those the votes contradict | 120 of 129 | 5 |
| Network grids placed by votes | 131 of 155 | 0 |
| Filtered colour plus voted network grids | 194 of 225 | 0 |

None committed a move on four wrong scrambles. The votes are too rough: within
half a sticker of the face centre for 60% of detected stickers on 400 unseen
rendered samples (median error 0.41 sticker widths), and 32% of 34 stickers on
the hand-labelled real frames (median 0.69).

The code is not in the app or the main scripts. To rerun it:

    git apply docs/experiments/face-centre-votes.patch
    WARM_START=<sticker-only model.weights.h5> python3 scripts/vision/train/train.py <out-dir> 10000

The sticker-only checkpoint is not committed. Without `WARM_START` the run starts
from scratch, which was not tried.

## Computer-drawn easy videos (26 December 2026): two decoder faults fixed

A clean rendered video (stickerless cube, no hands, plain background, three faces
visible, 15 turns, scramble supplied) showed faces read correctly in every frame
while the app lost the track after 2 to 4 moves. Two faults:

1. The search's "U before D" shortcut for commuting turns was applied to turns
   seen at different times, so "D, later U'" could not be expressed.
2. Mid-turn frames were treated as evidence. `inference/steady.ts` now keeps only
   readings that match the samples before and after, when that keeps at least 60%
   of them. Noisy videos, including the real clip, are decoded as before.

| Videos | Turn pace | Exact 15 of 15 |
| --- | --- | --- |
| 6 used to choose the rule | 1.5 s | 6 (before: 0, with 2 to 4 right) |
| 3 new, three viewing angles | 1.5 s | 3 |
| 2 new | 1.0 s | 2 |
| 2 new | 0.6 s | 2 |
| 1 new, held almost head-on (yaw -8, pitch 12) | 1.5 s | 0: 4 right, then 4 wrong |

One of the first six was also run through the app in headless Chromium (VP9,
15 of 15). **These videos are drawn by
`scripts/vision/synthetic/render_solve.py`. They say nothing about accuracy on
real footage.** The real clip is unchanged at 5 of 91. Waiting longer before
declaring the track lost raised that to 18 correct but also committed 27 wrong
moves and moves from wrong scrambles, so it was not adopted.

    pnpm exec tsx scripts/vision/eval-synthetic.ts 101 -40 28
    GAP=0.6 TURN=0.25 pnpm exec tsx scripts/vision/eval-synthetic.ts 106

## First recording from the repository owner (27 December 2026)

8 s, 1280x720, stickerless cube, seated indoors, 8 quarter turns, scramble known.
The clip is not in the repository. **No move was read from it.**

| Processing | Frames with a face (of 120) |
| --- | --- |
| As the app does it | 0 |
| Contrast 1.3, saturation 1.6 before detection | 4 |
| Splitting elongated (merged same-colour) quads | 22 |
| Both | 29 |

Contrast, saturation and splitting are **not in the app**: always on, each one
takes the earlier real clip from 5 committed moves to 0. Some of the 29 grids are
also shifted a column onto the side face. Sampling every frame rather than every
second one did not by itself help (1 of 240 with a face).

One fault was fixed: colour calibration learned from skin samples, which made this
video's orange stickers read as red. Calibration now ignores skin and grey.

## What limits it

With every reading replaced by the true colour (same visible faces and timing),
the decoder follows the true states through 38 of 91 turns and loses the track
at 26.7 s. With correctly placed readings available, two further problems remain:

1. Readings: faces caught mid-turn mix two layers' positions.
2. Visibility: too many turns pass without a readable face.

## Trained sticker network (not used by the app)

`scripts/vision/train` renders stickerless cubes with random pose, mid-turn
layers, fingers and blur, and trains a 17,271-parameter network to find
stickers. No real frame or label is used in training, though the renderer was
designed after viewing tuned-half frames. It finds 35 of 37 hand-labelled
stickers on the three fixture frames. Its grids are added only where the
colour-and-edge detector finds none; spacing, threshold and minimum support were
chosen on the tuned half.

| Measure | Without network | With network |
| --- | --- | --- |
| Frames with a face grid, tuned half | 44.6% | 56.3% |
| Frames with a face grid, untuned half | 20.1% | 42.6% |
| Sticker accuracy, untuned half | 96.4% | 93.5% |
| Frames with a readable face, whole clip | 29.1% | 45.2% |
| Correct moves committed from real readings | 5 | 0 |
| True states followed with true colours substituted | 38 of 91 | 61 of 91 |
| Frames with a measured pose | 0.6% | 7.4% |
| Median rotation-change error against the gyroscope | too few | 24 degrees |

The untuned half was scored twice with the network (before and after the skin
filter), so it is no longer a clean test.

Coverage improves, but some added grids are misplaced: phantom stickers on skin
shift the 3x3 window by a column. The decoder loses the track at 1.1 s with those
readings, even when they are down-weighted to a quarter. That is why the app does
not load the model.

To evaluate with the network:

    MODEL=scripts/vision/train/sticker-net.bin pnpm exec tsx scripts/vision/eval-facelets.ts ...

To retrain (CPU, about 75 minutes on two cores; needs tensorflow-cpu, numpy and
opencv): `python3 scripts/vision/train/train.py <out-dir> 14000`. The committed
weights came from a run that was interrupted and resumed from step 3000, so a
fresh run will not be bit-identical.

## Reproduce

    pnpm install --frozen-lockfile
    scripts/vision/fetch_sample.sh          # needs ffmpeg
    D=research-data/gtd1
    pnpm exec tsx scripts/vision/eval-facelets.ts $D/clip.mp4 $D/truth.json 0 2880
    pnpm exec tsx scripts/vision/eval-facelets.ts $D/clip.mp4 $D/truth.json 2880 5804
    DUMP=$D/obs.json pnpm exec tsx scripts/vision/eval-reconstruction.ts $D/clip.mp4 $D/truth.json
    pnpm exec tsx scripts/vision/eval-oracle.ts $D/obs.json $D/truth.json
    pnpm exec tsx scripts/vision/eval-ceiling.ts $D/obs.json $D/truth.json

`pnpm test` runs the real-frame regression tests on three committed frames
(`test-fixtures/vision`). These guard against regressions; they do not measure
generalisation. The decoder tests use simulated observations.
