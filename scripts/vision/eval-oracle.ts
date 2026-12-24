// Upper-bound diagnostic. EVALUATION ONLY: replaces every colour reading with the
// true colour, keeping the real video's timing, visible faces and hidden stickers.
// First: DUMP=obs.json tsx scripts/vision/eval-reconstruction.ts <clip> <truth>
// Then:  tsx scripts/vision/eval-oracle.ts obs.json <truth>
import { readFileSync } from "node:fs";
import { applyToFacelets, SOLVED_FACELETS } from "../../client/src/cube/facelets";
import { decodeMoves, GRID_ROTATIONS, type Observation } from "../../client/src/vision/inference/decoder";
import { loadTruth, stateAt } from "./truth";

const [observationsPath, truthPath] = process.argv.slice(2);
const truth = loadTruth(truthPath);
const { observations } = JSON.parse(readFileSync(observationsPath, "utf8")) as { observations: Observation[] };
const COLOR: Record<string, number> = { U: 0, D: 1, R: 2, L: 3, F: 4, B: 5 };
const OFFSET = [0, 27, 9, 36, 18, 45];
const perfect = observations.map(observation => {
  const { state } = stateAt(truth, Math.round(observation.timeSeconds * truth.fps));
  return {
    timeSeconds: observation.timeSeconds,
    faces: observation.faces.map(face => {
      const colorAt = (i: number) => COLOR[state[OFFSET[face.center] + i]];
      const scores = GRID_ROTATIONS.map(rotation => face.cells.reduce((sum, p, i) => sum + (p ? p[colorAt(rotation[i])] : 0), 0));
      const rotation = GRID_ROTATIONS[scores.indexOf(Math.max(...scores))];
      return { center: face.center, cells: face.cells.map((p, i) => p && [0, 1, 2, 3, 4, 5].map(c => c === colorAt(rotation[i]) ? 0.95 : 0.01)) };
    }),
  };
});
const result = decodeMoves(applyToFacelets(SOLVED_FACELETS, truth.scramble), perfect);
let state = applyToFacelets(SOLVED_FACELETS, truth.scramble);
const path = result.moves.map(move => truth.states.indexOf(state = applyToFacelets(state, move.notation)));
console.log(JSON.stringify({
  committedMoves: result.moves.length,
  furthestTrueStateReached: Math.max(0, ...path),
  statesOffTheTruePath: path.filter(index => index < 0).length,
  endsOnTruePath: path.length > 0 && path[path.length - 1] >= 0,
  lostAtSeconds: result.abstainedFromSeconds,
}, null, 1));
