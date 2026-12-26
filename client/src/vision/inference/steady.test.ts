import { describe, expect, it } from "vitest";
import type { Observation } from "./decoder";
import { steadyObservations } from "./steady";

const face = (colours: number[]) => ({ center: colours[4], cells: colours.map(c => Array.from({ length: 6 }, (_, i) => (i === c ? 0.95 : 0.01))) });
const before = face([1, 2, 3, 4, 0, 5, 1, 2, 3]);
const after = face([1, 2, 3, 4, 0, 5, 2, 2, 3]);
const frames = (faces: Array<ReturnType<typeof face>>): Observation[] => faces.map((f, i) => ({ timeSeconds: i / 15, faces: [f] }));
const mixed = face([5, 5, 3, 4, 0, 5, 1, 1, 3]);

describe("steady observations", () => {
  it("drops a reading that matches neither neighbour, as during a turn", () => {
    const input = frames([...Array(8).fill(before), mixed, ...Array(8).fill(after)]);
    const kept = steadyObservations(input);
    expect(kept.some(o => o.faces[0] === mixed)).toBe(false);
    expect(kept.length).toBeGreaterThan(10);
  });

  it("leaves a noisy video unchanged", () => {
    const input = frames(Array.from({ length: 12 }, (_, i) => [before, after, mixed][i % 3]));
    expect(steadyObservations(input)).toEqual(input);
  });
});
