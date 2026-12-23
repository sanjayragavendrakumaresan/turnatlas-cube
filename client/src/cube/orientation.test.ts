import { describe, expect, it } from "vitest";
import { solvedCube, cubeSignature } from "./cube";
import { allCubeOrientations, IDENTITY_ORIENTATION, orientCubies, orientationFromFaceCenters, transformVector } from "./orientation";

describe("camera-relative cube orientation", () => {
  it("enumerates exactly the 24 rigid cube orientations", () => {
    expect(allCubeOrientations()).toHaveLength(24);
    expect(new Set(allCubeOrientations().map(matrix => JSON.stringify(matrix))).size).toBe(24);
  });

  it("leaves the solved state unchanged under identity orientation", () => {
    expect(cubeSignature(orientCubies(solvedCube(), IDENTITY_ORIENTATION))).toBe(cubeSignature(solvedCube()));
  });

  it("reconstructs a rotation from two visible perpendicular centre stickers", () => {
    const rotation = orientationFromFaceCenters([
      { face: "F", cameraNormal: [1,0,0] },
      { face: "U", cameraNormal: [0,0,1] },
    ]);
    expect(rotation).not.toBeNull();
    expect(transformVector([0,0,1], rotation!)).toEqual([1,0,0]);
    expect(transformVector([0,1,0], rotation!)).toEqual([0,0,1]);
    expect(Math.round(rotation![0][0]*(rotation![1][1]*rotation![2][2]-rotation![1][2]*rotation![2][1]) - rotation![0][1]*(rotation![1][0]*rotation![2][2]-rotation![1][2]*rotation![2][0]) + rotation![0][2]*(rotation![1][0]*rotation![2][1]-rotation![1][1]*rotation![2][0]))).toBe(1);
  });

  it("rejects insufficient or contradictory centre observations", () => {
    expect(orientationFromFaceCenters([{ face: "F", cameraNormal: [1,0,0] }])).toBeNull();
    expect(orientationFromFaceCenters([
      { face: "F", cameraNormal: [1,0,0] },
      { face: "U", cameraNormal: [1,0,0] },
    ])).toBeNull();
  });

  it("rotates sticker normals as well as cubie positions", () => {
    const rotation = orientationFromFaceCenters([
      { face: "F", cameraNormal: [1,0,0] },
      { face: "U", cameraNormal: [0,0,1] },
    ]);
    const rotated = orientCubies(solvedCube(), rotation!);
    expect(rotated).toHaveLength(26);
    expect(rotated.some(cubie => cubie.stickers["x+"] === "F")).toBe(true);
  });
});
