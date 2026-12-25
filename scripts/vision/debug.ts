// Draw detected quads and face grids over frames: tsx scripts/vision/debug.ts <video> <out-dir> <stride> <from> <to>
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { detectFaces } from "../../client/src/vision/facelets/detect";
import type { Point, RgbaImage } from "../../client/src/vision/facelets/types";
import { readFrames } from "./frames";
import { loadNet } from "./model";

function line(image: RgbaImage, a: Point, b: Point, color: number[]) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)) + 1;
  for (let s = 0; s <= steps; s++) for (let d = 0; d < 4; d++) {
    const x = Math.round(a.x + (b.x - a.x) * s / steps) + (d & 1);
    const y = Math.round(a.y + (b.y - a.y) * s / steps) + (d >> 1);
    if (x >= 0 && y >= 0 && x < image.width && y < image.height) image.data.set([...color, 255], (y * image.width + x) * 4);
  }
}

const [video, out, stride = "120", from = "0", to = "2880"] = process.argv.slice(2);
const net = loadNet();
mkdirSync(out, { recursive: true });
let index = 0;
let found = 0;
for await (const { image } of readFrames(video, Number(stride), 540, 960, Number(from), Number(to))) {
  const { quads, faces } = detectFaces(image, net);
  for (const quad of quads) for (let i = 0; i < 4; i++) line(image, quad.corners[i], quad.corners[(i + 1) % 4], [255, 255, 255]);
  faces.forEach((face, f) => {
    for (let i = 0; i < 4; i++) line(image, face.corners[i], face.corners[(i + 1) % 4], f === 0 ? [0, 0, 0] : f === 1 ? [255, 0, 255] : [0, 255, 255]);
    for (const cell of face.cells) line(image, cell.center, { x: cell.center.x + 3, y: cell.center.y }, [0, 0, 0]);
  });
  found += faces.length;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", "540x960", "-i", "-", `${out}/d${String(++index).padStart(3, "0")}.png`], { input: image.data as Uint8Array });
}
console.log(`${index} frames, ${found} face grids`);
