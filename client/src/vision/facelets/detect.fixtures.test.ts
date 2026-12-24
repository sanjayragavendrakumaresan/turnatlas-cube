// Regression tests on real frames. See test-fixtures/vision/LICENSE.txt.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { classifyColor, DEFAULT_PALETTE } from "./color";
import { detectFaces } from "./detect";
import { COLORS, type FaceGrid } from "./types";

const root = join(__dirname, "../../../../test-fixtures/vision");
const { frames } = JSON.parse(readFileSync(join(root, "labels.json"), "utf8")) as {
  frames: Array<{ image: string; faces: Array<{ face: string; cells: Array<{ x: number; y: number; color: string | null } | null> }> }>;
};

/** A grid matches a hand-labelled face when every labelled cell has a distinct grid cell within 22 px (sticker pitch is about 60 px). */
function match(grid: FaceGrid, face: (typeof frames)[number]["faces"][number]) {
  const pairs = face.cells.flatMap(label => {
    if (!label) return [];
    const cell = grid.cells.find(c => Math.hypot(c.center.x - label.x, c.center.y - label.y) < 22);
    return cell ? [{ label, cell }] : [];
  });
  const labelled = face.cells.filter(Boolean).length;
  return labelled >= 9 && pairs.length === labelled ? pairs : null;
}

const results = frames.map(frame => {
  const png = PNG.sync.read(readFileSync(join(root, frame.image)));
  return { frame, grids: detectFaces(png).faces };
});

describe("face grids on real solve frames", () => {
  it("reports no grid where no face was hand-labelled", () => {
    for (const { frame, grids } of results) {
      for (const grid of grids) expect(frame.faces.some(face => match(grid, face)), frame.image).toBe(true);
    }
  });

  it("finds the clearly visible top face in each frame", () => {
    for (const { frame, grids } of results) {
      expect(grids.some(grid => match(grid, frame.faces[0])), frame.image).toBe(true);
    }
  });

  it("reads the colours of matched stickers", () => {
    let total = 0;
    let correct = 0;
    for (const { frame, grids } of results) for (const grid of grids) {
      const pairs = frame.faces.map(face => match(grid, face)).find(Boolean) ?? [];
      for (const { label, cell } of pairs) {
        const probabilities = classifyColor(cell.rgb, cell.purity, DEFAULT_PALETTE);
        if (!probabilities || !label.color) continue;
        total++;
        if (COLORS[probabilities.indexOf(Math.max(...probabilities))] === label.color) correct++;
      }
    }
    expect(total).toBeGreaterThanOrEqual(24);
    expect(correct / total).toBeGreaterThanOrEqual(0.9);
  });
});
