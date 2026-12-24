import type { ReconstructionSummary, WorkerRequest, WorkerResponse } from "./inference/messages";

/** Frame rate and size the evaluation in docs/reconstruction-evaluation.md was run at. */
export const ANALYSIS_FPS = 15;
export const ANALYSIS_LONG_SIDE = 960;

/** Sample an already-loaded video and run cube analysis in a worker, one frame at a time. */
export async function reconstructFromVideo(
  video: HTMLVideoElement,
  from: number,
  to: number,
  scramble: string,
  seek: (time: number) => Promise<void>,
  onProgress: (progress: number) => void,
): Promise<ReconstructionSummary> {
  const scale = ANALYSIS_LONG_SIDE / Math.max(video.videoWidth, video.videoHeight);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser could not create the cube analysis canvas.");

  const worker = new Worker(new URL("../workers/reconstruct.worker.ts", import.meta.url), { type: "module" });
  const ask = (request: WorkerRequest, transfer: Transferable[] = []) => new Promise<WorkerResponse>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<WorkerResponse>) =>
      event.data.type === "error" ? reject(new Error(event.data.message)) : resolve(event.data);
    worker.onerror = () => reject(new Error("The local cube analysis worker stopped unexpectedly."));
    worker.postMessage(request, transfer);
  });

  try {
    const count = Math.floor((to - from) * ANALYSIS_FPS) + 1;
    for (let index = 0; index < count; index++) {
      const timeSeconds = from + index / ANALYSIS_FPS;
      await seek(timeSeconds);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      await ask({ type: "frame", width: canvas.width, height: canvas.height, data, timeSeconds }, [data.buffer]);
      onProgress((index + 1) / count);
    }
    const response = await ask({ type: "finish", scramble, width: canvas.width, height: canvas.height });
    if (response.type !== "result") throw new Error("Cube analysis returned no result.");
    return response.result;
  } finally {
    worker.terminate();
  }
}
