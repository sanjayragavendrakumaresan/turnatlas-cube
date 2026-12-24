import { classifyColor } from "../vision/facelets/color";
import { COLORS } from "../vision/facelets/types";
import type { WorkerRequest, WorkerResponse } from "../vision/inference/messages";
import { Reconstructor, type GeometryFrame } from "../vision/inference/pipeline";

const reconstructor = new Reconstructor();
const geometry: GeometryFrame[] = [];
const reply = (message: WorkerResponse) => self.postMessage(message);

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.type === "frame") {
      geometry.push(reconstructor.addFrame(request, request.timeSeconds));
      reply({ type: "frame-done" });
      return;
    }
    const result = reconstructor.finish(request.scramble);
    reply({
      type: "result",
      result: {
        analysisWidth: request.width,
        analysisHeight: request.height,
        sampledFrames: result.coverage.frames,
        framesWithFace: result.coverage.framesWithFace,
        decode: result.decode,
        frames: geometry.map(frame => ({
          timeSeconds: frame.timeSeconds,
          faces: frame.faces.map(face => ({
            corners: face.corners,
            cells: face.cells.map(cell => {
              const probabilities = classifyColor(cell.rgb, cell.purity, result.palette);
              return { center: cell.center, color: probabilities ? COLORS[probabilities.indexOf(Math.max(...probabilities))] : null };
            }),
          })),
        })),
      },
    });
  } catch (error) {
    reply({ type: "error", message: error instanceof Error ? error.message : "Cube analysis failed." });
  }
};
