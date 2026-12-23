import { parseMoveSequence, type CubeMove } from "./cube";

export interface TimedMove {
  id: string;
  notation: string;
  startSeconds: number;
  endSeconds: number;
  source: "manual" | "model" | "smart_cube" | "unknown";
  confidence?: number;
  reviewed: boolean;
}

export interface ReplayState {
  moveIndex: number;
  appliedMoves: CubeMove[];
  sequence: string[];
  activeMove: TimedMove | null;
}

/** Derive reviewed cube moves at a video timestamp. The scramble is the initial state, not a performed turn. */
export function replayAtTime(scramble: string, moves: TimedMove[], seconds: number): ReplayState {
  if (!Number.isFinite(seconds) || seconds < 0) throw new Error("Replay timestamp must be a finite non-negative number.");
  const ordered = [...moves].sort((a, b) => a.startSeconds - b.startSeconds);
  const applied = ordered.filter(move => move.startSeconds <= seconds && move.reviewed && move.notation !== "?");
  const sequence = [scramble, ...applied.map(move => move.notation)].filter(Boolean);
  const parsed = parseMoveSequence(sequence.join(" "));
  if (parsed.invalidTokens.length) throw new Error(`Replay contains invalid move notation: ${parsed.invalidTokens.join(", ")}`);
  const activeMove = [...ordered].reverse().find(move => move.startSeconds <= seconds && move.endSeconds >= seconds) ?? null;
  return { moveIndex: applied.length, appliedMoves: parsed.moves, sequence: applied.map(move => move.notation), activeMove };
}

/** Validate and normalize a manually reviewed timestamped transcript. */
export function transcriptToTimedMoves(
  transcript: Array<{ notation: string; startSeconds: number; endSeconds: number }>,
  source: TimedMove["source"] = "manual",
): TimedMove[] {
  return transcript.map((move, index) => {
    if (!Number.isFinite(move.startSeconds) || !Number.isFinite(move.endSeconds) || move.startSeconds < 0 || move.endSeconds < move.startSeconds) {
      throw new Error(`Move ${index + 1} has an invalid time interval.`);
    }
    const parsed = parseMoveSequence(move.notation);
    if (parsed.invalidTokens.length || parsed.moves.length !== 1) throw new Error(`Move ${index + 1} must contain exactly one standard face turn.`);
    return { id: `transcript-${index + 1}`, notation: parsed.moves[0].notation, startSeconds: move.startSeconds, endSeconds: move.endSeconds, source, reviewed: true };
  });
}
