import { describe, expect, it } from "vitest";
import { detectCubeRegion, detectStickerCandidates, type StickerCandidate } from "./stickers";

function imageWithPatches(): ImageData {
  const width = 120;
  const height = 90;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < width * height; index++) {
    data[index * 4] = 35; data[index * 4 + 1] = 35; data[index * 4 + 2] = 35; data[index * 4 + 3] = 255;
  }
  const patch = (left: number, top: number, color: [number, number, number]) => {
    for (let y = top; y < top + 14; y++) for (let x = left; x < left + 14; x++) {
      const offset = (y * width + x) * 4;
      data[offset] = color[0]; data[offset + 1] = color[1]; data[offset + 2] = color[2];
    }
  };
  patch(20, 20, [230, 35, 30]); patch(55, 20, [25, 190, 55]); patch(90, 20, [30, 80, 225]);
  return { width, height, data, colorSpace: "srgb" } as ImageData;
}

describe("sticker colour proposals", () => {
  it("finds compact red, green, and blue regions with normalized bounds", () => {
    const candidates = detectStickerCandidates(imageWithPatches());
    expect(candidates).toHaveLength(3);
    expect(candidates.map(item => item.color).sort()).toEqual(["blue", "green", "red"]);
    expect(candidates.every(item => item.x >= 0 && item.x < 1 && item.width > 0 && item.x + item.width <= 1.001)).toBe(true);
  });

  it("keeps touching stickers of different colours as separate components", () => {
    const width = 90;
    const height = 50;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = 25; data[i * 4 + 1] = 25; data[i * 4 + 2] = 25; data[i * 4 + 3] = 255;
    }
    const tiles: Array<[number, [number, number, number]]> = [
      [10, [230, 30, 25]], [24, [245, 125, 20]], [38, [240, 220, 25]],
      [52, [25, 190, 55]], [66, [30, 80, 225]],
    ];
    for (const [left, color] of tiles) {
      for (let y = 16; y < 30; y++) for (let x = left; x < left + 14; x++) {
        const offset = (y * width + x) * 4;
        data[offset] = color[0]; data[offset + 1] = color[1]; data[offset + 2] = color[2];
      }
    }
    const candidates = detectStickerCandidates({ width, height, data } as ImageData);
    expect(candidates).toHaveLength(5);
    expect(candidates.map(item => item.color)).toEqual(["red", "orange", "yellow", "green", "blue"]);
  });

  it("ignores neutral backgrounds and undersized colour noise", () => {
    const image = imageWithPatches();
    expect(detectStickerCandidates(image)).toHaveLength(3);
    expect(detectStickerCandidates({ width: 2, height: 2, data: new Uint8ClampedArray(16) } as ImageData)).toEqual([]);
  });
});

describe("provisional cube region grouping", () => {
  const grid: StickerCandidate[] = Array.from({ length: 9 }, (_, index) => ({
    x: 0.35 + (index % 3) * 0.045, y: 0.42 + Math.floor(index / 3) * 0.045,
    width: 0.025, height: 0.025,
    color: (["red", "green", "blue", "yellow", "orange"] as const)[index % 5],
    confidence: 0.8,
  }));

  it("groups a compact sticker-like cluster and ignores a distant skin/background patch", () => {
    const candidates = [...grid, { x: 0.08, y: 0.15, width: 0.025, height: 0.025, color: "orange" as const, confidence: 0.9 }];
    const region = detectCubeRegion(candidates);
    expect(region).not.toBeNull();
    expect(region!.candidateIndices).toHaveLength(9);
    expect(region!.x).toBeGreaterThan(0.3);
    expect(region!.y).toBeGreaterThan(0.35);
  });

  it("does not claim a cube region from fewer than four patches", () => {
    expect(detectCubeRegion(grid.slice(0, 3))).toBeNull();
  });

  it("keeps tracking the nearby cube instead of jumping to a distant colourful cluster", () => {
    const first = detectCubeRegion(grid);
    expect(first).not.toBeNull();
    const distantCluster: StickerCandidate[] = Array.from({ length: 6 }, (_, index) => ({
      x: 0.72 + (index % 3) * 0.035,
      y: 0.78 + Math.floor(index / 3) * 0.035,
      width: 0.02,
      height: 0.02,
      color: (["orange", "yellow", "blue"] as const)[index % 3],
      confidence: 0.9,
    }));
    const tracked = detectCubeRegion([...grid, ...distantCluster], first);
    expect(tracked).not.toBeNull();
    expect(tracked!.x).toBeLessThan(0.6);
    expect(tracked!.y).toBeLessThan(0.7);
  });

  it("rejects a region that suddenly appears far from the previous cube location", () => {
    const previous = detectCubeRegion(grid);
    const distantOnly: StickerCandidate[] = Array.from({ length: 6 }, (_, index) => ({
      x: 0.72 + (index % 3) * 0.035,
      y: 0.78 + Math.floor(index / 3) * 0.035,
      width: 0.02,
      height: 0.02,
      color: (["orange", "yellow", "blue"] as const)[index % 3],
      confidence: 0.9,
    }));
    expect(detectCubeRegion(distantOnly, previous)).toBeNull();
  });
});
