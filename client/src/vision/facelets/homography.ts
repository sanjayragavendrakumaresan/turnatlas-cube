import type { Point } from "./types";

/** Solve a small dense linear system by Gaussian elimination with partial pivoting. */
export function solveLinear(matrix: number[][], vector: number[]): number[] | null {
  const n = vector.length;
  const rows = matrix.map((row, i) => [...row, vector[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    if (Math.abs(rows[pivot][col]) < 1e-9) return null;
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = rows[r][col] / rows[col][col];
      for (let c = col; c <= n; c++) rows[r][c] -= factor * rows[col][c];
    }
  }
  return rows.map((row, i) => row[n] / row[i]);
}

/**
 * Least-squares mapping from lattice coordinates to pixels. Affine for fewer
 * than 6 points (a homography would overfit), homography otherwise.
 * Returned as a row-major 3x3 matrix.
 */
export function fitHomography(source: Point[], target: Point[]): number[] | null {
  const projective = source.length >= 6;
  const size = projective ? 8 : 6;
  const ata = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const atb = new Array<number>(size).fill(0);
  const add = (row: number[], value: number) => {
    for (let i = 0; i < size; i++) {
      atb[i] += row[i] * value;
      for (let j = 0; j < size; j++) ata[i][j] += row[i] * row[j];
    }
  };
  source.forEach(({ x, y }, i) => {
    const { x: tx, y: ty } = target[i];
    const tail1 = projective ? [-x * tx, -y * tx] : [];
    const tail2 = projective ? [-x * ty, -y * ty] : [];
    add([x, y, 1, 0, 0, 0, ...tail1], tx);
    add([0, 0, 0, x, y, 1, ...tail2], ty);
  });
  const solution = solveLinear(ata, atb);
  if (!solution) return null;
  return projective ? [...solution, 1] : [...solution, 0, 0, 1];
}

export function project(h: number[], x: number, y: number): Point {
  const w = h[6] * x + h[7] * y + h[8];
  return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w };
}
