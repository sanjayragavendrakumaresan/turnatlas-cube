import { MOVE_PERMUTATIONS, QUARTER_MOVES, turnFacelets } from "../../cube/facelets";

/** Per-sticker probabilities over colour indices (COLORS order), or null when unknown. */
export type StickerProbabilities = number[] | null;
export interface FaceObservation { center: number; cells: StickerProbabilities[] }
export interface Observation { timeSeconds: number; faces: FaceObservation[] }

export interface DecodedMove {
  notation: string;
  startSeconds: number;
  endSeconds: number;
  /** Share of near-best hypotheses that contain this exact move at this position. */
  confidence: number;
}

export interface DecodeResult {
  /** Committed moves. Always a prefix of the solve; later turns are not guessed. */
  moves: DecodedMove[];
  status: "complete" | "partial" | "abstained";
  /** Why decoding stopped committing, for the report. */
  reason: string;
  abstainedFromSeconds: number | null;
  observationsUsed: number;
}

export interface DecoderOptions {
  beamWidth: number;
  /** Fastest turning rate considered, in quarter turns per second. */
  maxTurnsPerSecond: number;
  /** Log-probability cost of hypothesising one turn. */
  moveCost: number;
  /** Probability that a sticker reading is simply wrong. */
  noise: number;
  /** Hypotheses within this log-score of the best must agree before a move is committed. */
  agreementMargin: number;
  /** Stop when the best explanation's average per-sticker log-likelihood drops below this. */
  minimumFit: number;
  /** Informative observations needed after a move before it can be committed. */
  confirmations: number;
  /** Per-sticker log-likelihood of treating a whole face reading as an outlier (e.g. a layer mid-turn). */
  outlierFit: number;
}

export const DEFAULT_OPTIONS: DecoderOptions = {
  beamWidth: 400, maxTurnsPerSecond: 8, moveCost: 2.5, noise: 0.06,
  agreementMargin: 6, minimumFit: -0.55, confirmations: 3, outlierFit: -1.2,
};

/** Centre colour index -> facelet face offset (COLORS order: white yellow red orange green blue). */
const FACE_OF_COLOR = [0, 27, 9, 36, 18, 45];
/** Facelet letter -> colour index. */
const COLOR_OF_LETTER: Record<string, number> = { U: 0, D: 1, R: 2, L: 3, F: 4, B: 5 };
export const GRID_ROTATIONS = [[0, 1, 2, 3, 4, 5, 6, 7, 8], [6, 3, 0, 7, 4, 1, 8, 5, 2], [8, 7, 6, 5, 4, 3, 2, 1, 0], [2, 5, 8, 1, 4, 7, 0, 3, 6]];

interface CompiledFace { offset: number; cells: Array<[number, number[]]>[] }

function compile(face: FaceObservation, noise: number): CompiledFace {
  return {
    offset: FACE_OF_COLOR[face.center],
    cells: GRID_ROTATIONS.map(rotation => face.cells.flatMap((probabilities, i): Array<[number, number[]]> =>
      probabilities && i !== 4 ? [[rotation[i], probabilities.map(p => Math.log(p * (1 - noise) + noise / 6))]] : [])),
  };
}

/** Best log-likelihood of one observed face over its four unknown in-plane rotations. */
function faceScore(state: string, face: CompiledFace, outlierFit: number): number {
  let best = face.cells[0].length * outlierFit;
  for (const rotation of face.cells) {
    let sum = 0;
    for (const [sticker, logs] of rotation) sum += logs[COLOR_OF_LETTER[state[face.offset + sticker]]];
    if (sum > best) best = sum;
  }
  return best;
}

interface Path { move: number; step: number; previous: Path | null }
interface Hypothesis { state: string; score: number; path: Path | null; fit: number }

const pathMoves = (path: Path | null) => {
  const out: Path[] = [];
  for (let node = path; node; node = node.previous) out.push(node);
  return out.reverse();
};

/**
 * Two turns that cancel, or a redundant ordering of commuting opposite faces.
 * This only applies to turns hypothesised between the same two observations.
 * Turns seen at different times happened in that order: D then U must stay D, U.
 */
function redundant(previous: Path | null, move: number, step: number) {
  if (!previous || previous.step !== step) return false;
  if ((previous.move ^ 1) === move) return true;
  const a = previous.move >> 1;
  const b = move >> 1;
  return Math.abs(a - b) === 3 && a > b;
}

/**
 * Beam search over legal cube states. The starting state is the only outside
 * knowledge (from the user's scramble); every move comes from visual evidence.
 * The decoder commits a prefix only and abstains once evidence stops agreeing.
 */
export function decodeMoves(initialState: string, observations: Observation[], options: Partial<DecoderOptions> = {}): DecodeResult {
  const settings = { ...DEFAULT_OPTIONS, ...options };
  const usable = observations.filter(o => o.faces.some(f => f.cells.filter(Boolean).length >= 5))
    .sort((a, b) => a.timeSeconds - b.timeSeconds);
  const abstain = (reason: string): DecodeResult =>
    ({ moves: [], status: "abstained", reason, abstainedFromSeconds: observations[0]?.timeSeconds ?? 0, observationsUsed: usable.length });
  if (initialState.length !== 54 || MOVE_PERMUTATIONS.length !== 12) return abstain("No valid starting state.");
  if (usable.length < settings.confirmations) return abstain("Too few readable cube faces were found in this video.");

  let beam: Hypothesis[] = [{ state: initialState, score: 0, path: null, fit: 0 }];
  let previousTime = usable[0].timeSeconds;
  let committed: DecodedMove[] = [];
  let stoppedAt: number | null = null;
  let reason = "";

  for (let step = 0; step < usable.length; step++) {
    const observation = usable[step];
    const faces = observation.faces.map(face => compile(face, settings.noise));
    const stickers = faces.reduce((sum, face) => sum + face.cells[0].length, 0);
    const gap = observation.timeSeconds - previousTime;
    const depth = step === 0 ? 0 : Math.min(3, Math.max(1, Math.ceil(gap * settings.maxTurnsPerSecond)));

    const expanded = new Map<string, Hypothesis>();
    const offer = (candidate: Hypothesis) => {
      const existing = expanded.get(candidate.state);
      if (!existing || candidate.score > existing.score) expanded.set(candidate.state, candidate);
    };
    let frontier = beam;
    for (const hypothesis of beam) offer(hypothesis);
    for (let level = 0; level < depth; level++) {
      const next: Hypothesis[] = [];
      for (const hypothesis of frontier) {
        for (let move = 0; move < QUARTER_MOVES.length; move++) {
          if (redundant(hypothesis.path, move, step)) continue;
          next.push({
            state: turnFacelets(hypothesis.state, move),
            score: hypothesis.score - settings.moveCost,
            path: { move, step, previous: hypothesis.path },
            fit: hypothesis.fit,
          });
        }
      }
      for (const candidate of next) offer(candidate);
      // Keep deeper expansion bounded to the most promising parents.
      if (level + 1 < depth) {
        frontier = next.map(h => ({ h, s: faces.reduce((sum, face) => sum + faceScore(h.state, face, settings.outlierFit), h.score) }))
          .sort((a, b) => b.s - a.s).slice(0, settings.beamWidth).map(item => item.h);
      }
    }

    beam = [...expanded.values()].map(hypothesis => {
      const likelihood = faces.reduce((sum, face) => sum + faceScore(hypothesis.state, face, settings.outlierFit), 0);
      return { ...hypothesis, score: hypothesis.score + likelihood, fit: 0.6 * hypothesis.fit + 0.4 * (likelihood / Math.max(1, stickers)) };
    }).sort((a, b) => b.score - a.score).slice(0, settings.beamWidth);
    previousTime = observation.timeSeconds;

    if (beam[0].fit < settings.minimumFit) {
      stoppedAt = observation.timeSeconds;
      reason = "No legal move sequence explains the stickers seen from this point, so the track was lost.";
      break;
    }

    // Commit the moves every plausible hypothesis shares and that later frames have confirmed.
    const near = beam.filter(h => h.score >= beam[0].score - settings.agreementMargin);
    const paths = near.map(h => pathMoves(h.path));
    const best = paths[0];
    let agreed = 0;
    while (agreed < best.length && best[agreed].step <= step - settings.confirmations &&
      paths.filter(p => p[agreed]?.move === best[agreed].move).length >= near.length * 0.95) agreed++;
    for (let i = committed.length; i < agreed; i++) {
      const at = best[i].step;
      committed.push({
        notation: QUARTER_MOVES[best[i].move],
        startSeconds: usable[Math.max(0, at - 1)].timeSeconds,
        endSeconds: usable[at].timeSeconds,
        confidence: paths.filter(p => p[i]?.move === best[i].move).length / near.length,
      });
    }
  }

  const complete = stoppedAt === null && pathMoves(beam[0].path).length === committed.length;
  if (complete) return { moves: committed, status: "complete", reason: "All detected turns were confirmed by later frames.", abstainedFromSeconds: null, observationsUsed: usable.length };
  const from = stoppedAt ?? committed.at(-1)?.endSeconds ?? usable[0].timeSeconds;
  return {
    moves: committed,
    status: committed.length ? "partial" : "abstained",
    reason: reason || "The remaining turns are ambiguous: several different sequences explain the video equally well.",
    abstainedFromSeconds: from,
    observationsUsed: usable.length,
  };
}
