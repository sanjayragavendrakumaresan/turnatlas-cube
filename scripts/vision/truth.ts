// Loads smart-cube labels. EVALUATION ONLY: nothing under client/src may import this file.
import { readFileSync } from "node:fs";

export interface Truth {
  scramble: string;
  fps: number;
  moves: Array<{ move: string; frame: number }>;
  states: string[];
}

export function loadTruth(path: string): Truth {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  return { scramble: raw.solve.scramble, fps: raw.clip.fps, moves: raw.moves, states: raw.states };
}

/** Cube state at a video frame, and the distance in frames to the nearest turn. */
export function stateAt(truth: Truth, frame: number) {
  let applied = 0;
  let nearest = Infinity;
  for (const move of truth.moves) {
    if (move.frame <= frame) applied++;
    nearest = Math.min(nearest, Math.abs(move.frame - frame));
  }
  return { state: truth.states[applied], nearest };
}
