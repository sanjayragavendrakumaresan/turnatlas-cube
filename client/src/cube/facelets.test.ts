import { describe, expect, it } from "vitest";
import { applySequence, solvedCube } from "./cube";
import { applyToFacelets, MOVE_PERMUTATIONS, SOLVED_FACELETS, toFacelets } from "./facelets";

describe("facelet representation", () => {
  it("serialises a solved cube in URFDLB order", () => {
    expect(toFacelets(solvedCube())).toBe(SOLVED_FACELETS);
  });

  it("matches the standard facelet strings for single turns", () => {
    expect(applyToFacelets(SOLVED_FACELETS, "R")).toBe("UUFUUFUUF" + "RRRRRRRRR" + "FFDFFDFFD" + "DDBDDBDDB" + "LLLLLLLLL" + "UBBUBBUBB");
    expect(applyToFacelets(SOLVED_FACELETS, "U")).toBe("UUUUUUUUU" + "BBBRRRRRR" + "RRRFFFFFF" + "DDDDDDDDD" + "FFFLLLLLL" + "LLLBBBBBB");
  });

  it("agrees with the cubie model on a long mixed sequence", () => {
    const sequence = "R U R' U' F2 D B' L2 U' R2 F D2 L B";
    expect(applyToFacelets(SOLVED_FACELETS, sequence)).toBe(toFacelets(applySequence(solvedCube(), sequence)));
  });

  it("builds twelve genuine sticker permutations", () => {
    for (const permutation of MOVE_PERMUTATIONS) {
      expect(new Set(permutation).size).toBe(54);
      expect(permutation.filter((source, i) => source !== i)).toHaveLength(20);
    }
  });
});
