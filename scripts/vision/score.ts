import { COLORS, type ColorName } from "../../client/src/vision/facelets/types";
import { FACE_ORDER } from "../../client/src/cube/facelets";

/** Standard sticker colour of each face letter. */
export const FACE_COLOR: Record<string, ColorName> = { U: "white", R: "red", F: "green", D: "yellow", L: "orange", B: "blue" };
const ROTATIONS = [[0, 1, 2, 3, 4, 5, 6, 7, 8], [6, 3, 0, 7, 4, 1, 8, 5, 2], [8, 7, 6, 5, 4, 3, 2, 1, 0], [2, 5, 8, 1, 4, 7, 0, 3, 6]];

/**
 * Compare one observed grid with the true face named by its centre colour, over
 * the four in-plane rotations. Unknown cells count as neither right nor wrong.
 */
export function scoreFace(labels: Array<ColorName | null>, state: string) {
  const center = labels[4];
  const faceIndex = center ? FACE_ORDER.findIndex(face => FACE_COLOR[face] === center) : -1;
  const known = labels.filter(Boolean).length;
  if (faceIndex < 0) return { identified: false, known, correct: 0 };
  const face = state.slice(faceIndex * 9, faceIndex * 9 + 9);
  const correct = Math.max(...ROTATIONS.map(rotation => labels.filter((label, i) => label === FACE_COLOR[face[rotation[i]]]).length));
  return { identified: true, known, correct };
}

export const argmaxColor = (probabilities: number[] | null): ColorName | null =>
  probabilities ? COLORS[probabilities.indexOf(Math.max(...probabilities))] : null;
