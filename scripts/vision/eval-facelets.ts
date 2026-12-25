// Visible-sticker accuracy against smart-cube labels.
// tsx scripts/vision/eval-facelets.ts <clip.mp4> <truth.json> <fromFrame> <toFrame> [stride]
import { calibratePalette, classifyColor, DEFAULT_PALETTE, type Rgb } from "../../client/src/vision/facelets/color";
import { detectFaces } from "../../client/src/vision/facelets/detect";
import { readFrames } from "./frames";
import { loadNet } from "./model";
import { argmaxColor, scoreFace } from "./score";
import { loadTruth, stateAt } from "./truth";

const [video, truthPath, from = "0", to = "2880", stride = "12"] = process.argv.slice(2);
const truth = loadTruth(truthPath);
const net = loadNet();
const frames: Array<{ frame: number; faces: ReturnType<typeof detectFaces>["faces"] }> = [];
const samples: Rgb[] = [];
for await (const { frame, image } of readFrames(video, Number(stride), 540, 960, Number(from), Number(to))) {
  const { quads, faces } = detectFaces(image, net);
  samples.push(...quads.map(quad => quad.rgb));
  frames.push({ frame, faces });
}
const palette = calibratePalette(samples, DEFAULT_PALETTE);

let chanceCorrect = 0, chanceKnown = 0;
let grids = 0, identified = 0, known = 0, correct = 0, cells = 0, exact = 0, framesWithGrid = 0, confident = 0;
for (const { frame, faces } of frames) {
  const { state, nearest } = stateAt(truth, frame);
  if (faces.length) framesWithGrid++;
  if (nearest < 6) continue; // a layer is mid-turn
  for (const face of faces) {
    const labels = face.cells.map(cell => argmaxColor(classifyColor(cell.rgb, cell.purity, palette)));
    const score = scoreFace(labels, state);
    grids++; cells += 9;
    if (!score.identified) continue;
    identified++; known += score.known; correct += score.correct;
    // Baseline: the same readings scored against the state 25 turns away.
    const other = scoreFace(labels, truth.states[(truth.states.indexOf(state) + 25) % truth.states.length]);
    chanceCorrect += other.correct; chanceKnown += other.known;
    if (score.known >= 7) { confident++; if (score.correct === score.known) exact++; }
  }
}
const percent = (a: number, b: number) => b ? `${(100 * a / b).toFixed(1)}%` : "n/a";
console.log(JSON.stringify({
  frames: frames.length,
  framesWithFaceGrid: percent(framesWithGrid, frames.length),
  gridsScored: grids,
  gridsWithReadableCentre: percent(identified, grids),
  cellCoverage: percent(known, cells),
  stickerAccuracy: percent(correct, known),
  stickerAccuracyAgainstWrongState: percent(chanceCorrect, chanceKnown),
  gridsWith7PlusCells: confident,
  thoseFullyCorrect: percent(exact, confident),
}, null, 1));
