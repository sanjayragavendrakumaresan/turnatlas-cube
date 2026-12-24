import type { ColorName, FaceGrid } from "./types";

export type Vec = [number, number, number];
/** Row-major rotation taking cube coordinates to camera coordinates (x right, y down, z forward). */
export type Rotation = [Vec, Vec, Vec];

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a: Vec): Vec => scale(a, 1 / (Math.hypot(...a) || 1));

/** Outward normal of each centre colour in cube coordinates (+x R, +y U, +z F). */
const NORMAL: Record<ColorName, Vec> = {
  white: [0, 1, 0], yellow: [0, -1, 0], red: [1, 0, 0], orange: [-1, 0, 0], green: [0, 0, 1], blue: [0, 0, -1],
};

/** Typical phone main-camera focal length as a fraction of the longer image side. Not calibrated. */
export const FOCAL_FRACTION = 0.85;

export interface FacePlane {
  color: ColorName;
  /** Outward normal in camera coordinates. */
  normal: Vec;
  /** Direction of lattice "right" on this face, in camera coordinates. */
  right: Vec;
}

/** Recover a face's 3D orientation from its image homography (planar pose with assumed focal length). */
export function facePlane(grid: FaceGrid, color: ColorName, width: number, height: number): FacePlane {
  const h = grid.homography;
  const f = Math.max(width, height) * FOCAL_FRACTION;
  const column = (i: number): Vec => [(h[i] - (width / 2) * h[6 + i]) / f, (h[3 + i] - (height / 2) * h[6 + i]) / f, h[6 + i]];
  const sign = h[8] < 0 ? -1 : 1;
  const a = scale(column(0), sign);
  const b = scale(column(1), sign);
  // Nearest orthonormal pair to the two measured lattice axes.
  const mean = unit([unit(a)[0] + unit(b)[0], unit(a)[1] + unit(b)[1], unit(a)[2] + unit(b)[2]]);
  const difference = unit([unit(a)[0] - unit(b)[0], unit(a)[1] - unit(b)[1], unit(a)[2] - unit(b)[2]]);
  const right = unit([mean[0] + difference[0], mean[1] + difference[1], mean[2] + difference[2]]);
  const down = unit([mean[0] - difference[0], mean[1] - difference[1], mean[2] - difference[2]]);
  return { color, right, normal: unit(cross(down, right)) };
}

/** Rotation mapping the orthonormal frame of (cubeA, cubeB) onto that of (cameraA, cameraB). */
function fromPairs(cubeA: Vec, cubeB: Vec, cameraA: Vec, cameraB: Vec): Rotation {
  const basis = (a: Vec, b: Vec) => {
    const x = unit(a);
    const k = dot(b, x);
    const y = unit([b[0] - x[0] * k, b[1] - x[1] * k, b[2] - x[2] * k]);
    return [x, y, cross(x, y)];
  };
  const from = basis(cubeA, cubeB);
  const to = basis(cameraA, cameraB);
  return [0, 1, 2].map(r => [0, 1, 2].map(c => to[0][r] * from[0][c] + to[1][r] * from[1][c] + to[2][r] * from[2][c])) as Rotation;
}

/** Angle in degrees of the rotation taking a to b. */
export function rotationAngle(a: Rotation, b: Rotation): number {
  let trace = 0;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) trace += a[r][c] * b[r][c];
  return Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 180 / Math.PI;
}

/** The four poses consistent with one face, differing by quarter turns about its normal. */
export function candidatesFromOneFace(plane: FacePlane): Rotation[] {
  const normal = NORMAL[plane.color];
  const tangent: Vec = Math.abs(normal[1]) === 1 ? [1, 0, 0] : [0, 1, 0];
  const tangents = [tangent, cross(normal, tangent), scale(tangent, -1), scale(cross(normal, tangent), -1)];
  return tangents.map(t => fromPairs(normal, t, plane.normal, plane.right));
}

/** Full pose from two faces with perpendicular centre colours, or null. */
export function poseFromTwoFaces(a: FacePlane, b: FacePlane): Rotation | null {
  if (Math.abs(dot(NORMAL[a.color], NORMAL[b.color])) > 0) return null;
  if (Math.abs(dot(a.normal, b.normal)) > 0.6) return null; // measured planes are not roughly perpendicular
  return fromPairs(NORMAL[a.color], NORMAL[b.color], a.normal, b.normal);
}

export type TrackingStatus = "measured" | "coasting" | "lost";
export interface PoseSample { timeSeconds: number; status: TrackingStatus; rotation: Rotation | null; faces: ColorName[] }

/**
 * Temporal pose tracker. Two faces fix the pose; one face is disambiguated by
 * the previous pose; short occlusions coast; longer ones report "lost".
 */
export class PoseTracker {
  private last: { rotation: Rotation; time: number } | null = null;
  constructor(private readonly coastSeconds = 0.3, private readonly memorySeconds = 0.6, private readonly maxJumpDegrees = 60) {}

  update(timeSeconds: number, planes: FacePlane[]): PoseSample {
    const faces = planes.map(plane => plane.color);
    const recent = this.last && timeSeconds - this.last.time <= this.memorySeconds ? this.last : null;
    let rotation: Rotation | null = null;
    for (let i = 0; i < planes.length && !rotation; i++) {
      for (let j = i + 1; j < planes.length && !rotation; j++) rotation = poseFromTwoFaces(planes[i], planes[j]);
    }
    if (!rotation && recent && planes.length) {
      const best = candidatesFromOneFace(planes[0]).sort((a, b) => rotationAngle(recent.rotation, a) - rotationAngle(recent.rotation, b))[0];
      if (rotationAngle(recent.rotation, best) <= this.maxJumpDegrees) rotation = best;
    }
    if (rotation) {
      this.last = { rotation, time: timeSeconds };
      return { timeSeconds, status: "measured", rotation, faces };
    }
    if (this.last && timeSeconds - this.last.time <= this.coastSeconds) {
      return { timeSeconds, status: "coasting", rotation: this.last.rotation, faces };
    }
    return { timeSeconds, status: "lost", rotation: null, faces };
  }
}

