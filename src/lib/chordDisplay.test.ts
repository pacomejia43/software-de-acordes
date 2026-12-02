import { it, expect } from "vitest";
import { chordRepresentatives, readableChords } from "./chordDisplay";
import type { ChordSegment } from "./types";
import cases from "../../fixtures/chord-cleanup-cases.json";
import cueCases from "../../fixtures/chord-cue-cases.json";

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

it.each(cueCases)("writes only changes: $name", ({ input, expected }) => {
  const chords = input.map(make);
  const snapshot = JSON.stringify(chords);
  const representatives = chordRepresentatives(chords);
  expect(chords.map((c) => chords.indexOf(representatives.get(c)!))).toEqual(
    expected,
  );
  expect(JSON.stringify(chords)).toBe(snapshot);
  const timeline = readableChords(chords);
  for (const c of chords.filter((c) => c.label === "N"))
    expect(
      timeline.some(
        (t) =>
          t.label === "N" &&
          t.evidence_kind === c.evidence_kind &&
          t.start_ms <= c.start_ms &&
          t.end_ms >= c.end_ms,
      ),
    ).toBe(true);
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
