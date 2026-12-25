// The trained sticker network (research only; the app does not load it).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { detectStickerQuads, parseStickerNet, runLayers, toInput } from "./net";

const root = join(__dirname, "../../../..");
const fixtures = join(root, "test-fixtures/vision");
const bytes = readFileSync(join(root, "scripts/vision/train/sticker-net.bin"));
const net = parseStickerNet(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
const read = (name: string) => PNG.sync.read(readFileSync(join(fixtures, name)));

describe("sticker network", () => {
  it("matches the TensorFlow outputs it was exported from", () => {
    const reference = JSON.parse(readFileSync(join(fixtures, "net-parity.json"), "utf8")) as { height: number; width: number; cells: number[][] };
    const out = runLayers(net, toInput(read("gtd1-f1440.png")));
    expect([out.h, out.w]).toEqual([reference.height, reference.width]);
    let worst = 0;
    for (const [y, x, ...values] of reference.cells) {
      values.forEach((value, k) => { worst = Math.max(worst, Math.abs(out.data[(y * out.w + x) * out.c + k] - value)); });
    }
    expect(worst).toBeLessThan(0.01);
  });

  it("finds most hand-labelled stickers on real frames it was not trained on", () => {
    const { frames } = JSON.parse(readFileSync(join(fixtures, "labels.json"), "utf8")) as {
      frames: Array<{ image: string; faces: Array<{ cells: Array<{ x: number; y: number } | null> }> }>;
    };
    let labelled = 0;
    let found = 0;
    for (const frame of frames) {
      const quads = detectStickerQuads(net, read(frame.image));
      for (const cell of frame.faces.flatMap(face => face.cells)) {
        if (!cell) continue;
        labelled++;
        if (quads.some(quad => Math.hypot(quad.center.x - cell.x, quad.center.y - cell.y) < 22)) found++;
      }
    }
    console.log(`network found ${found} of ${labelled} labelled stickers`);
    expect(found / labelled).toBeGreaterThanOrEqual(0.6);
  });
});
