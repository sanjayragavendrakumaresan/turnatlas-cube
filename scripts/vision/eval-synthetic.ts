// Runs the app's pipeline on a computer-drawn solve. Needs python3 (numpy, opencv) and ffmpeg.
// tsx scripts/vision/eval-synthetic.ts <seed> [yaw=-40] [pitch=28]   (GAP and TURN env: seconds)
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyToFacelets, SOLVED_FACELETS } from "../../client/src/cube/facelets";
import { Reconstructor } from "../../client/src/vision/inference/pipeline";
import { readFrames } from "./frames";

async function main() {
  const [id = "1", yaw = "-40", pitch = "28"] = process.argv.slice(2);
  let seed = Number(id);
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const sequence = (length: number) => {
    const out: string[] = [];
    let last = "";
    while (out.length < length) {
      const face = "URFDLB"[Math.floor(random() * 6)];
      if (face === last) continue;
      last = face;
      out.push(face + (random() < 0.5 ? "'" : ""));
    }
    return out;
  };
  const scramble = sequence(20).join(" ");
  const moves = sequence(15);
  const states = [applyToFacelets(SOLVED_FACELETS, scramble)];
  for (const move of moves) states.push(applyToFacelets(states[states.length - 1], move));

  const directory = mkdtempSync(join(tmpdir(), "turnatlas-"));
  const spec = join(directory, "solve.json");
  const video = join(directory, "solve.mp4");
  writeFileSync(spec, JSON.stringify({ states, moves }));
  execFileSync("python3", [join("scripts/vision/synthetic", "render_solve.py"), spec, video, yaw, pitch]);
  const reconstructor = new Reconstructor();
  for await (const { frame, image } of readFrames(video, 2, 540, 960)) reconstructor.addFrame(image, frame / 30);
  const result = reconstructor.finish(scramble);
  rmSync(directory, { recursive: true, force: true });

  const read = result.decode.moves.map(m => m.notation);
  let right = 0;
  while (right < read.length && read[right] === moves[right]) right++;
  console.log(JSON.stringify({ seed: id, yaw, pitch, scramble, trueMoves: moves.join(" "), read: read.join(" "), right, wrongOrExtra: read.length - right, status: result.decode.status }));
}

main();
