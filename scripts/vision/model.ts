import { readFileSync } from "node:fs";
import { parseStickerNet } from "../../client/src/vision/facelets/net";

/**
 * Optional sticker network, selected with MODEL=<path>. The default is none,
 * which matches what the app runs.
 */
export function loadNet(path = process.env.MODEL) {
  if (!path || path === "none") return undefined;
  const bytes = readFileSync(path);
  return parseStickerNet(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
}
