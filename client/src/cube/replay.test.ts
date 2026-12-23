import { describe, expect, it } from "vitest";
import { replayAtTime, transcriptToTimedMoves } from "./replay";

describe("timestamped cube replay", () => {
  const moves = [
    { id: "m1", notation: "R", startSeconds: 1, endSeconds: 1.2, source: "manual" as const, reviewed: true },
    { id: "m2", notation: "U'", startSeconds: 1.5, endSeconds: 1.8, source: "manual" as const, reviewed: true },
    { id: "m3", notation: "F2", startSeconds: 2, endSeconds: 2.4, source: "unknown" as const, reviewed: false },
  ];

  it("does not apply moves before their timestamp", () => {
    expect(replayAtTime("", moves, 0.5).sequence).toEqual([]);
    expect(replayAtTime("", moves, 1.4).sequence).toEqual(["R"]);
  });

  it("applies reviewed turns in chronological order", () => {
    expect(replayAtTime("L", moves, 2.5).sequence).toEqual(["R", "U'"]);
    expect(replayAtTime("", moves, 2.5).moveIndex).toBe(2);
  });

  it("does not apply unreviewed or unknown candidates", () => {
    expect(replayAtTime("", moves, 2.5).sequence).toEqual(["R", "U'"]);
  });

  it("rejects invalid or multi-move transcript records", () => {
    expect(() => transcriptToTimedMoves([{ notation: "x", startSeconds: 0, endSeconds: 1 }])).toThrow();
    expect(() => transcriptToTimedMoves([{ notation: "R U", startSeconds: 0, endSeconds: 1 }])).toThrow();
  });

  it("rejects invalid time ranges", () => {
    expect(() => transcriptToTimedMoves([{ notation: "R", startSeconds: 2, endSeconds: 1 }])).toThrow();
  });
});
