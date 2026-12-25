import { classifyColor, DEFAULT_PALETTE } from "./color";
import { fitFaceGrids } from "./lattice";
import { detectStickerQuads, NET_PITCH, type StickerNet } from "./net";
import { segmentStickerQuads } from "./segment";
import type { FaceGrid, RgbaImage, StickerQuad } from "./types";

export interface FrameDetection { quads: StickerQuad[]; faces: FaceGrid[] }

/** A network-only grid needs this many supporting stickers (chosen on development frames). */
const NET_MIN_SUPPORT = 5;
const MAX_FACES = 3;

/**
 * Single-frame geometry with no temporal assumptions. Grids from colour-and-edge
 * segmentation come first because their sticker readings are more accurate. The
 * trained network, when supplied, adds faces that segmentation missed.
 */
export function detectFaces(image: RgbaImage, net?: StickerNet): FrameDetection {
  const quads = segmentStickerQuads(image);
  const faces = fitFaceGrids(image, quads);
  if (!net) return { quads, faces };
  // The network also fires on skin and grey clutter; such a quad must not decide
  // where a 3x3 window lies.
  const learned = detectStickerQuads(net, image).filter(quad => classifyColor(quad.rgb, 1, DEFAULT_PALETTE));
  for (const face of fitFaceGrids(image, learned, NET_PITCH)) {
    if (faces.length >= MAX_FACES || face.support < NET_MIN_SUPPORT) continue;
    const center = face.cells[4].center;
    const pitch = Math.hypot(face.cells[5].center.x - center.x, face.cells[5].center.y - center.y);
    if (faces.some(other => Math.hypot(other.cells[4].center.x - center.x, other.cells[4].center.y - center.y) < pitch)) continue;
    faces.push(face);
  }
  return { quads: [...quads, ...learned], faces };
}
