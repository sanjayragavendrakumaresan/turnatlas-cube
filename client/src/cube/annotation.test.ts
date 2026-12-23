import { describe, expect, it } from "vitest";
import { parseAnnotationDocument } from "./annotation";

const valid = {
  video: "solve-01.mp4",
  fps: 120,
  width: 1080,
  height: 1920,
  camera_view: "oblique",
  puzzle: "3x3",
  scramble: "R U R'",
  moves: [
    { notation: "F2", start_ms: 1200, end_ms: 1320, source: "smart_cube", verified: true },
    { notation: "U'", start_ms: 1400, end_ms: 1510, source: "manual", verified: false }
  ],
  consent: "Recorded by the contributor for local research."
};

describe("annotation sidecar parser", () => {
  it("converts milliseconds to timestamped candidates and preserves verification", () => {
    const parsed = parseAnnotationDocument(JSON.stringify(valid), 10);
    expect(parsed.video).toBe("solve-01.mp4");
    expect(parsed.bursts.map(move => move.move)).toEqual(["F2", "U'"]);
    expect(parsed.bursts.map(move => move.startSeconds)).toEqual([1.2, 1.4]);
    expect(parsed.bursts.map(move => move.reviewed)).toEqual([true, false]);
    expect(parsed.bursts[0].source).toBe("smart_cube");
  });

  it("rejects malformed JSON and incorrect puzzle metadata", () => {
    expect(() => parseAnnotationDocument("{")).toThrow(/valid JSON/);
    expect(() => parseAnnotationDocument(JSON.stringify({ ...valid, puzzle: "2x2" }))).toThrow(/3x3/);
  });

  it("rejects invalid and multi-move entries", () => {
    expect(() => parseAnnotationDocument(JSON.stringify({
      ...valid,
      moves: [{ ...valid.moves[0], notation: "R U" }]
    }))).toThrow(/exactly one/);
  });

  it("rejects timestamps beyond the selected video", () => {
    expect(() => parseAnnotationDocument(JSON.stringify({
      ...valid,
      moves: [{ ...valid.moves[0], start_ms: 9500, end_ms: 10500 }]
    }), 10)).toThrow(/video duration/);
  });

  it("requires an explicit verification flag", () => {
    expect(() => parseAnnotationDocument(JSON.stringify({
      ...valid,
      moves: [{ ...valid.moves[0], verified: "yes" }]
    }))).toThrow(/verified/);
  });
});
