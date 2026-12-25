// End-to-end, video-only reconstruction scored against smart-cube labels.
// tsx scripts/vision/eval-reconstruction.ts <clip.mp4> <truth.json> [stride=8] [fromFrame] [toFrame]
import { readFileSync, writeFileSync } from "node:fs";
import { applyToFacelets, SOLVED_FACELETS } from "../../client/src/cube/facelets";
import { rotationAngle, type Rotation } from "../../client/src/vision/facelets/pose";
import { Reconstructor } from "../../client/src/vision/inference/pipeline";
import { readFrames } from "./frames";
import { loadNet } from "./model";
import { loadTruth } from "./truth";

const [video, truthPath, stride = "8", from = "0", to = "100000"] = process.argv.slice(2);
const truth = loadTruth(truthPath);
const reconstructor = new Reconstructor(loadNet());
const started = Date.now();
for await (const { frame, image } of readFrames(video, Number(stride), 540, 960, Number(from), Number(to))) {
  reconstructor.addFrame(image, frame / truth.fps);
}
// The only label-derived input is the scramble, which the user would type in.
const result = reconstructor.finish(truth.scramble);

const predicted = result.decode.moves;
const actual = truth.moves.filter(m => m.frame >= Number(from) && m.frame < Number(to)).map(m => ({ move: m.move, time: m.frame / truth.fps }));
// In-order matching (longest common subsequence) with a 0.5 s timing tolerance.
const table = Array.from({ length: predicted.length + 1 }, () => new Array<number>(actual.length + 1).fill(0));
const same = (i: number, j: number) => predicted[i].notation === actual[j].move && Math.abs(predicted[i].endSeconds - actual[j].time) <= 0.5;
for (let i = predicted.length - 1; i >= 0; i--) for (let j = actual.length - 1; j >= 0; j--) {
  table[i][j] = same(i, j) ? 1 + table[i + 1][j + 1] : Math.max(table[i + 1][j], table[i][j + 1]);
}
const errors: number[] = [];
for (let i = 0, j = 0; i < predicted.length && j < actual.length;) {
  if (same(i, j) && table[i][j] === 1 + table[i + 1][j + 1]) { errors.push(Math.abs(predicted[i].endSeconds - actual[j].time)); i++; j++; }
  else if (table[i + 1][j] >= table[i][j + 1]) i++; else j++;
}
let correctPrefix = 0;
while (correctPrefix < predicted.length && predicted[correctPrefix].notation === actual[correctPrefix]?.move) correctPrefix++;

// Turn order and half-turn direction can differ while the cube states agree.
let cubeState = applyToFacelets(SOLVED_FACELETS, truth.scramble);
const statePath = predicted.map(m => truth.states.indexOf(cubeState = applyToFacelets(cubeState, m.notation)));

// Pose: compare how far the cube rotated between two instants, which is
// independent of the gyro's and camera's coordinate conventions.
const raw = JSON.parse(readFileSync(truthPath, "utf8"));
const { slope_frames_per_ms: slope, intercept_frames: intercept } = raw.time_to_frame;
const gyro: Array<{ time: number; rotation: Rotation }> = raw.orientations.map((o: { t_ms: number; quat: number[] }) => {
  const [w, x, y, z] = o.quat;
  return { time: (slope * o.t_ms + intercept) / truth.fps, rotation: [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ] as Rotation };
});
const gyroAt = (time: number) => gyro.reduce((best, g) => Math.abs(g.time - time) < Math.abs(best.time - time) ? g : best);
const measured = result.poses.filter(p => p.status === "measured" && Math.abs(gyroAt(p.timeSeconds).time - p.timeSeconds) < 0.15);
const poseErrors: number[] = [];
for (let i = 0; i < measured.length; i++) {
  const a = measured[i];
  const b = measured.slice(i + 1).find(p => p.timeSeconds - a.timeSeconds >= 1);
  if (b) poseErrors.push(Math.abs(rotationAngle(a.rotation!, b.rotation!) - rotationAngle(gyroAt(a.timeSeconds).rotation, gyroAt(b.timeSeconds).rotation)));
}
const median = (values: number[]) => values.length ? [...values].sort((a, b) => a - b)[values.length >> 1] : null;
const ratio = (a: number, b: number) => b ? +(a / b).toFixed(3) : null;
const report = {
  secondsToRun: Math.round((Date.now() - started) / 1000),
  framesSampled: result.coverage.frames,
  framesWithReadableFace: ratio(result.coverage.framesWithFace, result.coverage.frames),
  status: result.decode.status,
  reason: result.decode.reason,
  abstainedFromSeconds: result.decode.abstainedFromSeconds,
  trueMoves: actual.length,
  committedMoves: predicted.length,
  matchedMoves: table[0][0],
  movePrecision: ratio(table[0][0], predicted.length),
  moveRecall: ratio(table[0][0], actual.length),
  correctPrefix,
  endsOnTrueState: statePath.length ? statePath[statePath.length - 1] >= 0 : null,
  exactSequence: predicted.length === actual.length && correctPrefix === actual.length,
  medianTimestampErrorSeconds: median(errors),
  poseMeasuredShare: ratio(result.poses.filter(p => p.status === "measured").length, result.poses.length),
  poseLostShare: ratio(result.poses.filter(p => p.status === "lost").length, result.poses.length),
  medianRotationChangeErrorDegrees: median(poseErrors),
  posePairs: poseErrors.length,
};
console.log(JSON.stringify(report, null, 1));
if (process.env.DUMP) writeFileSync(process.env.DUMP, JSON.stringify({ observations: result.observations, predicted }));
