import { applyToFacelets, SOLVED_FACELETS } from "../../cube/facelets";
import { calibratePalette, DEFAULT_PALETTE, type Palette, type Rgb } from "../facelets/color";
import { detectFaces } from "../facelets/detect";
import type { StickerNet } from "../facelets/net";
import { facePlane, PoseTracker, type PoseSample } from "../facelets/pose";
import { COLORS, type FaceGrid, type RgbaImage } from "../facelets/types";
import { decodeMoves, type DecodeResult, type DecoderOptions, type Observation } from "./decoder";
import { observeFace } from "./observe";
import { steadyObservations } from "./steady";

export interface GeometryFrame { timeSeconds: number; width: number; height: number; faces: FaceGrid[] }

export interface Reconstruction {
  version: 1;
  provenance: "model";
  palette: Palette;
  observations: Observation[];
  poses: PoseSample[];
  coverage: { frames: number; framesWithFace: number };
  decode: DecodeResult;
}

/**
 * Video-only reconstruction. Inputs are pixels plus an optional user scramble;
 * no sensor log, sidecar or label may reach this class.
 */
export class Reconstructor {
  private readonly frames: GeometryFrame[] = [];
  private readonly colors: Rgb[] = [];

  constructor(private readonly net?: StickerNet) {}

  addFrame(image: RgbaImage, timeSeconds: number): GeometryFrame {
    const { quads, faces } = detectFaces(image, this.net);
    this.colors.push(...quads.map(quad => quad.rgb));
    const frame = { timeSeconds, width: image.width, height: image.height, faces };
    this.frames.push(frame);
    return frame;
  }

  finish(scramble: string, options: Partial<DecoderOptions> = {}): Reconstruction {
    const palette = calibratePalette(this.colors, DEFAULT_PALETTE);
    const tracker = new PoseTracker();
    const poses: PoseSample[] = [];
    const observations: Observation[] = [];
    for (const frame of this.frames) {
      const planes = [];
      const faces = [];
      for (const grid of frame.faces) {
        const face = observeFace(grid, palette);
        if (!face) continue;
        faces.push(face);
        planes.push(facePlane(grid, COLORS[face.center], frame.width, frame.height));
      }
      poses.push(tracker.update(frame.timeSeconds, planes));
      if (faces.length) observations.push({ timeSeconds: frame.timeSeconds, faces });
    }
    const decode: DecodeResult = scramble.trim()
      ? decodeMoves(applyToFacelets(SOLVED_FACELETS, scramble), steadyObservations(observations), options)
      : {
          moves: [], status: "abstained", abstainedFromSeconds: 0, observationsUsed: 0,
          reason: "A scramble is required. The starting state cannot yet be read from video alone.",
        };
    return {
      version: 1, provenance: "model", palette, observations, poses,
      coverage: { frames: this.frames.length, framesWithFace: observations.length },
      decode,
    };
  }
}
