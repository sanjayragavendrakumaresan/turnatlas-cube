import { describe, expect, it } from "vitest";
import { FOCAL_FRACTION, facePlane, PoseTracker, rotationAngle, type Rotation, type Vec } from "./pose";
import { fitHomography } from "./homography";
import type { ColorName, FaceGrid } from "./types";

const W = 540, H = 960;
const NORMAL = { white: [0, 1, 0], green: [0, 0, 1], red: [1, 0, 0] } as const;
/** right and down directions of each face on the unfolded net */
const AXES = { white: [[1, 0, 0], [0, 0, 1]], green: [[1, 0, 0], [0, -1, 0]], red: [[0, 0, -1], [0, -1, 0]] } as const;

const mul = (r: Rotation, v: readonly number[]): Vec => [0, 1, 2].map(i => r[i][0] * v[0] + r[i][1] * v[1] + r[i][2] * v[2]) as Vec;
const rx = (a: number): Rotation => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const ry = (a: number): Rotation => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const compose = (a: Rotation, b: Rotation) => [0, 1, 2].map(r => [0, 1, 2].map(c => a[r][0] * b[0][c] + a[r][1] * b[1][c] + a[r][2] * b[2][c])) as Rotation;

/** Render the lattice homography a pinhole camera would see for one face. */
function project(color: keyof typeof NORMAL, rotation: Rotation): FaceGrid {
  const source: Array<{ x: number; y: number }> = [];
  const target: Array<{ x: number; y: number }> = [];
  const f = H * FOCAL_FRACTION;
  for (let row = 0; row < 3; row++) for (let column = 0; column < 3; column++) {
    const [right, down] = AXES[color];
    const p = mul(rotation, [0, 1, 2].map(k => NORMAL[color][k] * 1.5 + right[k] * (column - 1) + down[k] * (row - 1)));
    source.push({ x: column, y: row });
    target.push({ x: W / 2 + f * p[0] / (p[2] + 14), y: H / 2 + f * p[1] / (p[2] + 14) });
  }
  return { cells: [], corners: [], support: 9, residual: 0, homography: fitHomography(source, target)! };
}

// Cube frame is y-up, camera frame is y-down: start with a half turn about x, then tilt.
const truth = compose(rx(-0.6), compose(ry(-0.7), rx(Math.PI)));
const plane = (color: ColorName, rotation: Rotation) => facePlane(project(color as keyof typeof NORMAL, rotation), color, W, H);

describe("cube pose from face grids", () => {
  it("recovers a known rotation from two faces", () => {
    const sample = new PoseTracker().update(0, [plane("white", truth), plane("green", truth)]);
    expect(sample.status).toBe("measured");
    expect(rotationAngle(sample.rotation!, truth)).toBeLessThan(2);
  });

  it("follows a single face using the previous pose, then coasts, then reports loss", () => {
    const tracker = new PoseTracker();
    tracker.update(0, [plane("white", truth), plane("green", truth)]);
    const moved = compose(ry(0.2), truth);
    const single = tracker.update(0.1, [plane("white", moved)]);
    expect(rotationAngle(single.rotation!, moved)).toBeLessThan(3);
    expect(tracker.update(0.2, []).status).toBe("coasting");
    expect(tracker.update(2, []).status).toBe("lost");
  });

  it("does not invent a pose from one face with no history", () => {
    expect(new PoseTracker().update(0, [plane("white", truth)]).status).toBe("lost");
  });
});
