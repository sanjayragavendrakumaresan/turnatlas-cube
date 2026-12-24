import { spawn } from "node:child_process";
import type { RgbaImage } from "../../client/src/vision/facelets/types";

/** Stream every `stride`-th frame of a video as RGBA, scaled to `width`, using ffmpeg. */
export async function* readFrames(path: string, stride: number, width: number, height: number, from = 0, to = Infinity) {
  const filter = `select='gte(n\\,${from})*not(mod(n-${from}\\,${stride})${Number.isFinite(to) ? `)*lt(n\\,${to}` : ""})',scale=${width}:${height}`;
  const child = spawn("ffmpeg", ["-v", "error", "-i", path, "-vf", filter, "-vsync", "0", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { stdio: ["ignore", "pipe", "inherit"] });
  const size = width * height * 4;
  let buffer = Buffer.alloc(0);
  let frame = from;
  for await (const chunk of child.stdout) {
    buffer = Buffer.concat([buffer, chunk as Buffer]);
    while (buffer.length >= size) {
      const image: RgbaImage = { width, height, data: new Uint8Array(buffer.subarray(0, size)) };
      buffer = buffer.subarray(size);
      yield { frame, image };
      frame += stride;
    }
  }
}
