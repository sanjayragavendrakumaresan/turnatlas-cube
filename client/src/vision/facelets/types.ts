export type ColorName = "white" | "yellow" | "red" | "orange" | "green" | "blue";
export const COLORS: ColorName[] = ["white", "yellow", "red", "orange", "green", "blue"];

export interface Point { x: number; y: number }

/** Minimal image shape shared by browser ImageData and the Node evaluation tools. */
export interface RgbaImage { width: number; height: number; data: Uint8Array | Uint8ClampedArray }

export interface StickerQuad {
  center: Point;
  /** Edge vectors of the fitted parallelogram, in pixels. u points right-ish, v down-ish. */
  u: Point;
  v: Point;
  area: number;
  corners: Point[];
  rgb: [number, number, number];
}

export interface FaceCell {
  center: Point;
  rgb: [number, number, number];
  /** Fraction of sampled pixels close to the median colour. */
  purity: number;
  /** True when a segmented sticker quad supports this cell (not just extrapolation). */
  supported: boolean;
}

export interface FaceGrid {
  /** Row-major, image-oriented: index 0 is top-left, 4 is the centre. */
  cells: FaceCell[];
  /** Outer corners: top-left, top-right, bottom-right, bottom-left. */
  corners: Point[];
  support: number;
  /** RMS lattice residual as a fraction of sticker pitch. */
  residual: number;
  /** Maps lattice coordinates (column, row; 0..2 are cell centres) to pixels. */
  homography: number[];
}
