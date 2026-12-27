import { COLORS, type ColorName } from "./types";

export type Rgb = [number, number, number];

export function rgbToHsv(r: number, g: number, b: number): Rgb {
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  let hue = 0;
  if (delta > 0) {
    if (max === r) hue = 60 * (((g - b) / delta) % 6);
    else if (max === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
  }
  return [hue < 0 ? hue + 360 : hue, max === 0 ? 0 : delta / max, max / 255];
}

/** Coarse pixel class used only for segmentation: 0 = not sticker-like, 1..6 = COLORS index + 1. */
export function segmentationClass(r: number, g: number, b: number): number {
  const [h, s, v] = rgbToHsv(r, g, b);
  if (s < 0.2 && v > 0.55) return 1; // white
  if (v < 0.25 || s < 0.45) return 0;
  if (h >= 300 || h < 9) return 3; // red, including glare-shifted pink
  if (h < 36) return s >= 0.68 ? 4 : 0; // orange; skin is less saturated
  if (h < 75) return 2; // yellow
  if (h < 175) return 5; // green
  if (h < 265) return 6; // blue
  return 0;
}

/**
 * Colour feature that is mostly insensitive to shading: opponent chromaticity
 * plus a weak brightness term (needed to separate white from grey shadow).
 */
export function colorFeature([r, g, b]: Rgb): Rgb {
  const max = Math.max(r, g, b, 1);
  return [(r - g) / max, (g - b) / max, (max / 255) * 0.25];
}

export type Palette = Record<ColorName, Rgb>;

/** Generic starting palette for stickerless speed cubes. Refined per video by calibratePalette. */
export const DEFAULT_PALETTE: Palette = {
  white: [225, 225, 230],
  yellow: [225, 235, 40],
  red: [225, 30, 50],
  orange: [250, 110, 25],
  green: [25, 200, 80],
  blue: [25, 100, 215],
};

const distance = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function skinOrGrey(rgb: Rgb) {
  const [h, s, v] = rgbToHsv(...rgb);
  const skinLike = h >= 5 && h < 40 && s > 0.2 && s < 0.66;
  const greyLike = s < 0.4 && (s >= 0.2 || v < 0.55);
  return skinLike || greyLike;
}

/**
 * Per-video calibration: k-means over observed sticker colours, seeded with the
 * generic palette so cluster identity is preserved. Uses no ground-truth labels.
 */
export function calibratePalette(samples: Rgb[], seed: Palette = DEFAULT_PALETTE, iterations = 8): Palette {
  const palette: Palette = { ...seed };
  // Skin and grey must not teach the palette: skin pulls "orange" towards itself
  // and real orange stickers then read as red.
  const usable = samples.filter(sample => !skinOrGrey(sample));
  if (usable.length < 60) return palette;
  const features = usable.map(colorFeature);
  let centers = COLORS.map(name => colorFeature(seed[name]));
  for (let step = 0; step < iterations; step++) {
    const sums = COLORS.map(() => ({ f: [0, 0, 0], rgb: [0, 0, 0], n: 0 }));
    features.forEach((feature, index) => {
      let best = 0;
      for (let c = 1; c < centers.length; c++) if (distance(feature, centers[c]) < distance(feature, centers[best])) best = c;
      if (distance(feature, centers[best]) > 0.45) return;
      const sum = sums[best];
      for (let k = 0; k < 3; k++) { sum.f[k] += feature[k]; sum.rgb[k] += usable[index][k]; }
      sum.n++;
    });
    centers = centers.map((center, c) => sums[c].n >= 5 ? sums[c].f.map(value => value / sums[c].n) as Rgb : center);
    COLORS.forEach((name, c) => {
      if (sums[c].n >= 5) palette[name] = sums[c].rgb.map(value => value / sums[c].n) as Rgb;
    });
  }
  return palette;
}

/**
 * Probability for each of COLORS, or null when the sample does not look like a
 * sticker (finger, gap, mixed region, deep shadow) and must be treated as unknown.
 */
export function classifyColor(rgb: Rgb, purity: number, palette: Palette, sigma = 0.16): number[] | null {
  const v = rgbToHsv(...rgb)[2];
  if (purity < 0.6 || v < 0.22) return null;
  if (skinOrGrey(rgb)) return null;
  const feature = colorFeature(rgb);
  const distances = COLORS.map(name => distance(feature, colorFeature(palette[name])));
  if (Math.min(...distances) > 0.5) return null;
  const weights = distances.map(d => Math.exp(-(d * d) / (2 * sigma * sigma)));
  const total = weights.reduce((a, b) => a + b, 0);
  return total > 0 ? weights.map(w => w / total) : null;
}
