import { describe, it, expect } from "vitest";
import { activeAt, validateEdits, sections } from "./timeline";
import type { ChordSegment } from "./types";
const chord = (
  start_ms: number,
  end_ms: number,
  label = "C",
): ChordSegment => ({
  start_ms,
  end_ms,
  label,
  root: 0,
  quality: "major",
  score: 0.8,
  evidence_kind: "harmonic",
  engine_version: "test",
});
describe("playback timeline", () => {
  it("uses half-open intervals and never invents chords in gaps", () => {
    const segments = [chord(0, 1000), chord(2000, 3000, "Am")];
    expect(activeAt(segments, 999)?.label).toBe("C");
    expect(activeAt(segments, 1000)).toBeUndefined();
    expect(activeAt(segments, 2000)?.label).toBe("Am");
    expect(activeAt(segments, 3000)).toBeUndefined();
  });
  it("retains instrumental intro and outro independently of lyrics", () => {
    const rows = sections(
      6000,
      [{ start_ms: 2000, end_ms: 4000, text: "Una frase" }],
      [chord(0, 3000), chord(3000, 6000, "Am")],
    );
    expect(rows.map((r) => [r.start_ms, r.end_ms, r.text])).toEqual([
      [0, 2000, null],
      [2000, 4000, "Una frase"],
      [4000, 6000, null],
    ]);
    expect(rows[1].chords.map((c) => c.label)).toEqual(["C", "Am"]);
  });
  it("rejects overlapping, nonfinite and out-of-range edits", () => {
    expect(
      validateEdits(3000, [], [chord(0, 2000), chord(1000, 3000)]),
    ).toBeTruthy();
    expect(validateEdits(3000, [], [chord(NaN, 2000)])).toBeTruthy();
    expect(validateEdits(3000, [], [chord(0, 3001)])).toBeTruthy();
    expect(
      validateEdits(
        3000,
        [{ start_ms: 0, end_ms: 3000, text: "Bien" }],
        [chord(0, 3000)],
      ),
    ).toBeNull();
  });
});
