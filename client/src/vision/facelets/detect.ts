import { fitFaceGrids } from "./lattice";
import { segmentStickerQuads } from "./segment";
import type { FaceGrid, RgbaImage, StickerQuad } from "./types";

export interface FrameDetection { quads: StickerQuad[]; faces: FaceGrid[] }

/** Single-frame geometry: sticker quads, then 3x3 face grids. No temporal assumptions. */
export function detectFaces(image: RgbaImage): FrameDetection {
  const quads = segmentStickerQuads(image);
  return { quads, faces: fitFaceGrids(image, quads) };
}
