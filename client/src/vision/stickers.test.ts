import { describe, expect, it } from "vitest";
import { detectStickerCandidates } from "./stickers";

function imageWithPatches(): ImageData {
  const width = 120;
  const height = 90;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < width * height; index++) {
    data[index * 4] = 35;
    data[index * 4 + 1] = 35;
    data[index * 4 + 2] = 35;
    data[index * 4 + 3] = 255;
  }
  const patch = (left: number, top: number, color: [number, number, number]) => {
    for (let y = top; y < top + 14; y++) for (let x = left; x < left + 14; x++) {
      const offset = (y * width + x) * 4;
      data[offset] = color[0];
      data[offset + 1] = color[1];
      data[offset + 2] = color[2];
    }
  };
  patch(20, 20, [230, 35, 30]);
  patch(55, 20, [25, 190, 55]);
  patch(90, 20, [30, 80, 225]);
  return { width, height, data, colorSpace: "srgb" } as ImageData;
}

describe("sticker colour proposals", () => {
  it("finds compact red, green, and blue regions with normalized bounds", () => {
    const candidates = detectStickerCandidates(imageWithPatches());
    expect(candidates).toHaveLength(3);
    expect(candidates.map(item => item.color).sort()).toEqual(["blue", "green", "red"]);
    expect(candidates.every(item => item.x >= 0 && item.x < 1 && item.width > 0 && item.x + item.width <= 1.001)).toBe(true);
  });

  it("ignores neutral backgrounds and undersized colour noise", () => {
    const image = imageWithPatches();
    const candidates = detectStickerCandidates(image);
    expect(candidates).toHaveLength(3);
    expect(detectStickerCandidates({ width: 2, height: 2, data: new Uint8ClampedArray(16) } as ImageData)).toEqual([]);
  });
});
