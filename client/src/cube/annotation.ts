import { parseMoveSequence } from "./cube";
import type { MotionBurst } from "../vision/motion";

export type AnnotationMoveSource = "manual" | "smart_cube" | "unknown";

export interface ImportedAnnotation {
  video: string;
  fps: number;
  width: number;
  height: number;
  scramble: string;
  bursts: Array<MotionBurst & {
    move: string;
    source: AnnotationMoveSource;
    reviewed: boolean;
  }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Annotation field "${field}" must be a non-empty string.`);
  }
  return value.trim();
}

function positiveNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Annotation field "${field}" must be a positive number.`);
  }
  return value;
}

/** Validate a transcript sidecar; this does not prove its labels or video pairing are correct. */
export function parseAnnotationDocument(raw: string, durationSeconds?: number): ImportedAnnotation {
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch {
    throw new Error("The transcript file is not valid JSON.");
  }
  if (!isRecord(value)) throw new Error("The transcript root must be a JSON object.");

  const video = requiredText(value.video, "video");
  const fps = positiveNumber(value.fps, "fps");
  const width = positiveNumber(value.width, "width");
  const height = positiveNumber(value.height, "height");
  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    throw new Error("Annotation width and height must be whole pixels.");
  }
  if (value.puzzle !== "3x3") throw new Error('Only "3x3" puzzle annotations are supported.');
  requiredText(value.consent, "consent");

  const scramble = typeof value.scramble === "string" ? value.scramble.trim() : "";
  const parsedScramble = parseMoveSequence(scramble);
  if (parsedScramble.invalidTokens.length) {
    throw new Error(`Invalid scramble notation: ${parsedScramble.invalidTokens.join(", ")}`);
  }

  if (!Array.isArray(value.moves)) throw new Error('Annotation field "moves" must be an array.');
  const bursts = value.moves.map((entry: unknown, index: number) => {
    if (!isRecord(entry)) throw new Error(`Move ${index + 1} must be an object.`);
    const notation = requiredText(entry.notation, `moves[${index}].notation`);
    const parsedMove = parseMoveSequence(notation);
    if (parsedMove.invalidTokens.length || parsedMove.moves.length !== 1) {
      throw new Error(`Move ${index + 1} must contain exactly one standard face turn.`);
    }

    const startMs = entry.start_ms;
    const endMs = entry.end_ms;
    if (!Number.isInteger(startMs) || !Number.isInteger(endMs) || (startMs as number) < 0 || (endMs as number) < (startMs as number)) {
      throw new Error(`Move ${index + 1} has an invalid millisecond interval.`);
    }
    if (durationSeconds && (endMs as number) > durationSeconds * 1000) {
      throw new Error(`Move ${index + 1} ends after the selected video duration.`);
    }
    if (entry.source !== "manual" && entry.source !== "smart_cube" && entry.source !== "other") {
      throw new Error(`Move ${index + 1} has an unsupported source.`);
    }
    if (typeof entry.verified !== "boolean") {
      throw new Error(`Move ${index + 1} must declare whether it is verified.`);
    }

    const source: AnnotationMoveSource = entry.source === "other" ? "unknown" : entry.source;
    return {
      id: `annotation-${index + 1}`,
      startSeconds: (startMs as number) / 1000,
      endSeconds: (endMs as number) / 1000,
      activity: 0,
      move: parsedMove.moves[0].notation,
      source,
      reviewed: entry.verified,
    };
  });

  return { video, fps, width, height, scramble, bursts };
}
