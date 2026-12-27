import { describe, expect, it } from "vitest";
import { calibratePalette, classifyColor, DEFAULT_PALETTE, type Rgb } from "./color";
import { COLORS } from "./types";

describe("per-video colour calibration", () => {
  it("does not let skin turn real orange stickers into red", () => {
    // Values sampled from a real webcam recording: dim orange and red stickers, plenty of skin.
    const orange: Rgb = [211, 90, 56];
    const red: Rgb = [146, 52, 52];
    const skin: Rgb = [190, 135, 105];
    const samples = [...Array(100).fill(skin), ...Array(30).fill(orange), ...Array(30).fill(red)] as Rgb[];
    const palette = calibratePalette(samples, DEFAULT_PALETTE);
    const name = (rgb: Rgb) => {
      const probabilities = classifyColor(rgb, 1, palette)!;
      return COLORS[probabilities.indexOf(Math.max(...probabilities))];
    };
    expect(name(orange)).toBe("orange");
    expect(name(red)).toBe("red");
  });
});
