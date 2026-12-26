// Decoder logic on SIMULATED observations. These say nothing about real-video accuracy.
import { describe, expect, it } from "vitest";
import { applyToFacelets, SOLVED_FACELETS } from "../../cube/facelets";
import { decodeMoves, GRID_ROTATIONS, type Observation } from "./decoder";

const COLOR = { U: 0, D: 1, R: 2, L: 3, F: 4, B: 5 } as const;
const OFFSET = [0, 27, 9, 36, 18, 45];
const scramble = "R U F' L2 D B R' U2";
const solution = "R U R' U' F D L B' U R".split(" ");

function simulate(centers: (frame: number) => number[], framesPerMove = 6, moves = solution): Observation[] {
  let state = applyToFacelets(SOLVED_FACELETS, scramble);
  const observations: Observation[] = [];
  let frame = 0;
  for (let m = 0; m <= moves.length; m++) {
    if (m > 0) state = applyToFacelets(state, moves[m - 1]);
    for (let k = 0; k < framesPerMove; k++, frame++) {
      observations.push({
        timeSeconds: frame / 15,
        faces: centers(frame).map((center, f) => ({
          center,
          cells: Array.from({ length: 9 }, (_, i) => {
            const source = GRID_ROTATIONS[(frame + f) % 4][i];
            const color = COLOR[state[OFFSET[center] + source] as keyof typeof COLOR];
            return Array.from({ length: 6 }, (_, c) => c === color ? 0.95 : 0.01);
          }),
        })),
      });
    }
  }
  return observations;
}

const start = applyToFacelets(SOLVED_FACELETS, scramble);

describe("move decoder (simulated observations)", () => {
  it("recovers an exact sequence when three faces are regularly visible", () => {
    const views = [[0, 4, 2], [1, 5, 3], [0, 5, 2], [1, 4, 3]];
    const result = decodeMoves(start, simulate(frame => views[Math.floor(frame / 2) % 4]));
    expect(result.moves.map(m => m.notation)).toEqual(solution);
    expect(result.status).toBe("complete");
  });

  it("abstains instead of guessing when the turning layers are never seen clearly", () => {
    // Only the top face is visible: D turns cannot be observed.
    const result = decodeMoves(start, simulate(() => [0]));
    expect(result.status).not.toBe("complete");
    const committed = result.moves.map(m => m.notation);
    expect(committed).toEqual(solution.slice(0, committed.length));
  });

  it("abstains when the starting state does not match the video", () => {
    const views = [[0, 4, 2], [1, 5, 3]];
    const wrong = applyToFacelets(SOLVED_FACELETS, "F2 L D' B2 R F U' L'");
    const result = decodeMoves(wrong, simulate(frame => views[Math.floor(frame / 2) % 2]));
    expect(result.status).toBe("abstained");
    expect(result.moves).toEqual([]);
  });

  it("keeps the observed order of opposite-face turns made at different times", () => {
    // Regression: "D U'" was forbidden in favour of "U' D", losing the track.
    const moves = "R D U' F L R' B U".split(" ");
    const views = [[0, 4, 2], [1, 5, 3], [0, 5, 2], [1, 4, 3]];
    const result = decodeMoves(start, simulate(frame => views[Math.floor(frame / 2) % 4], 6, moves));
    expect(result.moves.map(m => m.notation)).toEqual(moves);
  });

  it("abstains without enough observations", () => {
    expect(decodeMoves(start, []).status).toBe("abstained");
  });
});
