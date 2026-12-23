import type { Cubie, Normal, Vec3 } from "./cube";

export type OrientationMatrix = [[number, number, number], [number, number, number], [number, number, number]];

export interface FaceCenterObservation {
  /** Canonical sticker colour/face identity, e.g. the green centre is F. */
  face: "U" | "D" | "L" | "R" | "F" | "B";
  /** Outward normal of that face in camera/world coordinates, in cube-axis units. */
  cameraNormal: Vec3;
}

export const IDENTITY_ORIENTATION: OrientationMatrix = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

const NORMALS: Record<Normal, Vec3> = {
  "x+": [1, 0, 0], "x-": [-1, 0, 0],
  "y+": [0, 1, 0], "y-": [0, -1, 0],
  "z+": [0, 0, 1], "z-": [0, 0, -1],
};

const FACE_NORMAL: Record<FaceCenterObservation["face"], Vec3> = {
  R: [1, 0, 0], L: [-1, 0, 0],
  U: [0, 1, 0], D: [0, -1, 0],
  F: [0, 0, 1], B: [0, 0, -1],
};

function key(vector: Vec3): string {
  return vector.join(",");
}

function determinant(matrix: OrientationMatrix): number {
  const [[a,b,c],[d,e,f],[g,h,i]] = matrix;
  return a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);
}

export function transformVector(vector: Vec3, matrix: OrientationMatrix): Vec3 {
  return [
    matrix[0][0]*vector[0] + matrix[0][1]*vector[1] + matrix[0][2]*vector[2],
    matrix[1][0]*vector[0] + matrix[1][1]*vector[1] + matrix[1][2]*vector[2],
    matrix[2][0]*vector[0] + matrix[2][1]*vector[1] + matrix[2][2]*vector[2],
  ];
}

function normalForVector(vector: Vec3): Normal {
  const entry = (Object.entries(NORMALS) as [Normal, Vec3][]).find(([,candidate]) => key(candidate) === key(vector));
  if (!entry) throw new Error("Orientation produced a non-axis-aligned sticker normal.");
  return entry[0];
}

/** Rotate every cubie and sticker into the camera-relative cube orientation. */
export function orientCubies(cubies: Cubie[], orientation: OrientationMatrix): Cubie[] {
  if (Math.abs(determinant(orientation)) !== 1) throw new Error("Cube orientation must be an orthogonal rotation matrix.");
  return cubies.map(cubie => {
    const position = transformVector(cubie.position, orientation);
    const stickers: Cubie["stickers"] = {};
    for (const [normal, face] of Object.entries(cubie.stickers) as [Normal, NonNullable<Cubie["stickers"][Normal]>][]) {
      stickers[normalForVector(transformVector(NORMALS[normal], orientation))] = face;
    }
    return { position, stickers };
  });
}

/**
 * Build a proper cube rotation from colour-identified centre stickers and their
 * camera-space outward normals. At least two perpendicular faces are required.
 * The vision detector is responsible for producing reliable observations.
 */
export function orientationFromFaceCenters(observations: FaceCenterObservation[]): OrientationMatrix | null {
  const unique = new Map<string, Vec3>();
  for (const observation of observations) {
    const canonical = FACE_NORMAL[observation.face];
    const normal = observation.cameraNormal;
    if (normal.some(value => !Number.isInteger(value) || Math.abs(value) > 1) || normal.every(value => value === 0)) continue;
    if (normal.reduce((sum, value) => sum + value*value, 0) !== 1) continue;
    const prior = unique.get(observation.face);
    if (prior && key(prior) !== key(normal)) return null;
    unique.set(observation.face, normal);
    // Opposite centre colours cannot point in the same camera direction.
    for (const [otherFace, otherNormal] of unique) {
      if (otherFace !== observation.face && key(FACE_NORMAL[otherFace]) === key([-canonical[0],-canonical[1],-canonical[2]]) && key(otherNormal) === key(normal)) return null;
    }
  }
  const pairs = [...unique.entries()];
  if (pairs.length < 2) return null;

  // Matrix columns are the camera-space directions of canonical +X, +Y and +Z.
  const columns: Partial<Record<"x"|"y"|"z", Vec3>> = {};
  for (const [face, normal] of pairs) {
    if (face === "R") columns.x = normal;
    if (face === "L") columns.x = normal.map(value => -value) as Vec3;
    if (face === "U") columns.y = normal;
    if (face === "D") columns.y = normal.map(value => -value) as Vec3;
    if (face === "F") columns.z = normal;
    if (face === "B") columns.z = normal.map(value => -value) as Vec3;
  }
  const known = Object.entries(columns).filter((entry): entry is ["x"|"y"|"z", Vec3] => Boolean(entry[1]));
  for (let i=0;i<known.length;i++) for (let j=i+1;j<known.length;j++) {
    const dot = known[i][1].reduce((sum,value,index)=>sum+value*known[j][1][index],0);
    if (dot !== 0) return null;
  }
  if (!columns.x || !columns.y || !columns.z) return null;
  const matrix: OrientationMatrix = [
    [columns.x[0], columns.y[0], columns.z[0]],
    [columns.x[1], columns.y[1], columns.z[1]],
    [columns.x[2], columns.y[2], columns.z[2]],
  ];
  return determinant(matrix) === 1 ? matrix : null;
}

/** Enumerate the 24 physically valid rigid orientations of a cube. */
export function allCubeOrientations(): OrientationMatrix[] {
  const permutations = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  const signOptions = [-1,1];
  const result: OrientationMatrix[] = [];
  for (const permutation of permutations) for (const sx of signOptions) for (const sy of signOptions) for (const sz of signOptions) {
    const matrix: OrientationMatrix = [[0,0,0],[0,0,0],[0,0,0]];
    matrix[0][permutation[0]] = sx;
    matrix[1][permutation[1]] = sy;
    matrix[2][permutation[2]] = sz;
    if (determinant(matrix) === 1) result.push(matrix);
  }
  return result;
}
