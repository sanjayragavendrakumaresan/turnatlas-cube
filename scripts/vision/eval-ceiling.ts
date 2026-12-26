// DIAGNOSTIC ONLY: uses labels to delete wrong face readings, then decodes.
// It measures what better grid placement could be worth. It is not a result.
// tsx scripts/vision/eval-ceiling.ts <observations.json> <truth.json>
import { readFileSync } from "node:fs";
import { applyToFacelets, SOLVED_FACELETS } from "../../client/src/cube/facelets";
import { decodeMoves, type Observation } from "../../client/src/vision/inference/decoder";
import { argmaxColor, scoreFace } from "./score";
import { loadTruth, stateAt } from "./truth";

const [dump, truthPath] = process.argv.slice(2);
const truth = loadTruth(truthPath);
const observations: Observation[] = JSON.parse(readFileSync(dump, "utf8")).observations;
const start = applyToFacelets(SOLVED_FACELETS, truth.scramble);

for (const threshold of [0, 0.7, 0.85, 1]) {
  const kept = observations.map(o => {
    const { state } = stateAt(truth, Math.round(o.timeSeconds * truth.fps));
    const faces = o.faces.filter(face => {
      if (!threshold) return true;
      const score = scoreFace(face.cells.map(argmaxColor), state);
      return score.identified && score.correct / score.known >= threshold;
    });
    return { ...o, faces };
  }).filter(o => o.faces.length);
  const { moves, abstainedFromSeconds } = decodeMoves(start, kept);
  let prefix = 0;
  while (prefix < moves.length && moves[prefix].notation === truth.moves[prefix]?.move) prefix++;
  let state = start;
  const onTrueState = moves.filter(m => truth.states.includes(state = applyToFacelets(state, m.notation))).length;
  console.log(JSON.stringify({
    keptIfCorrectShareAtLeast: threshold, observations: kept.length, committed: moves.length,
    correctPrefix: prefix, onTrueState, abstainedFromSeconds,
  }));
}
