import { it, expect } from "vitest";
import { readableChords } from "./chordDisplay";
import type { ChordSegment } from "./types";
import cases from "../../fixtures/chord-cleanup-cases.json";

const make = (values: (string | number)[]): ChordSegment => ({
  start_ms: Number(values[0]),
  end_ms: Number(values[1]),
  label: String(values[2]),
  evidence_kind: String(values[3]),
  root: null,
  quality: null,
  score: 0.8,
  engine_version: "test",
});
it.each(cases)("cleans $name conservatively", ({ input, expected }) => {
  const chords = input.map(make);
  const snapshot = JSON.stringify(chords);
  const result = readableChords(chords);
  expect(result.map((c) => [c.start_ms, c.end_ms, c.label])).toEqual(expected);
  expect(JSON.stringify(chords)).toBe(snapshot);
  expect(readableChords(result)).toEqual(result);
});

it("keeps the first explicit word position while leaving stored intervals unchanged", () => {
  const input = [
    make([0, 1000, "C", "harmonic"]),
    make([1000, 2000, "C", "manual"]),
    make([2000, 3000, "C", "manual"]),
  ];
  input[1].lyric_anchor = { lyric_index: 1, char_index: 2 };
  input[2].lyric_anchor = { lyric_index: 1, char_index: 8 };
  input.forEach(Object.freeze);
  const output = readableChords(input);
  expect(output).toHaveLength(1);
  expect(output[0].lyric_anchor).toEqual(input[1].lyric_anchor);
  expect(output[0].end_ms).toBe(3000);
  expect(input[0].end_ms).toBe(1000);
});
