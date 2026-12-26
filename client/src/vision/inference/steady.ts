import { GRID_ROTATIONS, type FaceObservation, type Observation } from "./decoder";

/** Neighbouring samples must be at most this far apart (the app samples at 15 fps). */
const NEIGHBOUR_SECONDS = 0.1;
/** Below this share of steady faces the video is too noisy for the filter to help. */
const MINIMUM_KEPT = 0.6;

const colour = (probabilities: number[] | null) => probabilities ? probabilities.indexOf(Math.max(...probabilities)) : -1;

function sameReading(a: FaceObservation, b: FaceObservation) {
  return a.center === b.center && GRID_ROTATIONS.some(rotation => {
    let agree = 0;
    for (let i = 0; i < 9; i++) {
      const x = colour(a.cells[i]);
      const y = colour(b.cells[rotation[i]]);
      if (x < 0 || y < 0) continue;
      if (x !== y) return false;
      agree++;
    }
    return agree >= 5;
  });
}

/**
 * A layer that is mid-turn shows stickers from two states, and they change from
 * one sample to the next. Keep only faces that read the same just before and
 * just after. If that would discard much of the video, return it unchanged.
 */
export function steadyObservations(observations: Observation[]): Observation[] {
  const seen = (index: number, time: number, face: FaceObservation) => {
    const other = observations[index];
    return !!other && Math.abs(other.timeSeconds - time) <= NEIGHBOUR_SECONDS && other.faces.some(f => sameReading(face, f));
  };
  const steady = observations
    .map((o, n) => ({ ...o, faces: o.faces.filter(face => seen(n - 1, o.timeSeconds, face) && seen(n + 1, o.timeSeconds, face)) }))
    .filter(o => o.faces.length);
  const count = (list: Observation[]) => list.reduce((sum, o) => sum + o.faces.length, 0);
  return count(steady) >= MINIMUM_KEPT * count(observations) ? steady : observations;
}
