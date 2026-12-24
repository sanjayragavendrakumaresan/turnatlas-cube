import { applyMove, parseMoveSequence, solvedCube, type Cubie, type Face, type Normal } from "./cube";

/** Facelet strings use the standard URFDLB face order, nine row-major stickers per face. */
export const FACE_ORDER: Face[] = ["U", "R", "F", "D", "L", "B"];
export const SOLVED_FACELETS = FACE_ORDER.map(face => face.repeat(9)).join("");

type Vec = [number, number, number];
/** For each face: outward normal, then the 3D directions of image-right and image-down on the unfolded net. */
const FRAMES: Record<Face, { normal: Normal; n: Vec; right: Vec; down: Vec }> = {
  U: { normal: "y+", n: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1] },
  R: { normal: "x+", n: [1, 0, 0], right: [0, 0, -1], down: [0, -1, 0] },
  F: { normal: "z+", n: [0, 0, 1], right: [1, 0, 0], down: [0, -1, 0] },
  D: { normal: "y-", n: [0, -1, 0], right: [1, 0, 0], down: [0, 0, -1] },
  L: { normal: "x-", n: [-1, 0, 0], right: [0, 0, 1], down: [0, -1, 0] },
  B: { normal: "z-", n: [0, 0, -1], right: [-1, 0, 0], down: [0, -1, 0] },
};

export function toFacelets(cube: Cubie[]): string {
  const byPosition = new Map(cube.map(cubie => [cubie.position.join(","), cubie]));
  return FACE_ORDER.map(face => {
    const { normal, n, right, down } = FRAMES[face];
    let out = "";
    for (let row = -1; row <= 1; row++) for (let column = -1; column <= 1; column++) {
      const position = [0, 1, 2].map(k => n[k] + right[k] * column + down[k] * row);
      out += byPosition.get(position.join(","))!.stickers[normal];
    }
    return out;
  }).join("");
}

export const QUARTER_MOVES = ["U", "U'", "R", "R'", "F", "F'", "D", "D'", "L", "L'", "B", "B'"] as const;

/** permutations[m][i] is the source index of the sticker that move m places at index i. */
export const MOVE_PERMUTATIONS: number[][] = (() => {
  // Label every sticker uniquely by composing the cubie model with itself.
  const home = solvedCube();
  return QUARTER_MOVES.map(notation => {
    const move = parseMoveSequence(notation).moves[0];
    const tagged = home.map(cubie => ({
      position: cubie.position,
      stickers: Object.fromEntries(Object.keys(cubie.stickers).map(normal => [normal, `${cubie.position}|${normal}`])),
    })) as unknown as Cubie[];
    const index = new Map<string, number>();
    const labelsOf = (cube: Cubie[]) => {
      const byPosition = new Map(cube.map(cubie => [cubie.position.join(","), cubie]));
      const labels: string[] = [];
      for (const face of FACE_ORDER) {
        const { normal, n, right, down } = FRAMES[face];
        for (let row = -1; row <= 1; row++) for (let column = -1; column <= 1; column++) {
          const position = [0, 1, 2].map(k => n[k] + right[k] * column + down[k] * row);
          labels.push(byPosition.get(position.join(","))!.stickers[normal] as string);
        }
      }
      return labels;
    };
    labelsOf(tagged).forEach((label, i) => index.set(label, i));
    return labelsOf(applyMove(tagged, move)).map(label => index.get(label)!);
  });
})();

export function turnFacelets(state: string, move: number): string {
  const permutation = MOVE_PERMUTATIONS[move];
  let out = "";
  for (let i = 0; i < 54; i++) out += state[permutation[i]];
  return out;
}

/** Apply a standard move sequence (U R F D L B with ' or 2) to a facelet string. */
export function applyToFacelets(state: string, sequence: string): string {
  const parsed = parseMoveSequence(sequence);
  if (parsed.invalidTokens.length) throw new Error(`Invalid move notation: ${parsed.invalidTokens.join(", ")}`);
  return parsed.moves.reduce((current, move) => {
    const index = QUARTER_MOVES.indexOf((move.turns === -1 ? `${move.face}'` : move.face) as typeof QUARTER_MOVES[number]);
    const once = turnFacelets(current, index);
    return move.turns === 2 ? turnFacelets(once, index) : once;
  }, state);
}
