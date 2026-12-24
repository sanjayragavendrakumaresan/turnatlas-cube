import type { ColorName, Point } from "../facelets/types";
import type { DecodeResult } from "./decoder";

/** Lightweight per-frame geometry for drawing over the source video. */
export interface OverlayFrame {
  timeSeconds: number;
  faces: Array<{ corners: Point[]; cells: Array<{ center: Point; color: ColorName | null }> }>;
}

export interface ReconstructionSummary {
  analysisWidth: number;
  analysisHeight: number;
  sampledFrames: number;
  framesWithFace: number;
  frames: OverlayFrame[];
  decode: DecodeResult;
}

export type WorkerRequest =
  | { type: "frame"; width: number; height: number; data: Uint8ClampedArray; timeSeconds: number }
  | { type: "finish"; scramble: string; width: number; height: number };

export type WorkerResponse =
  | { type: "frame-done" }
  | { type: "result"; result: ReconstructionSummary }
  | { type: "error"; message: string };
