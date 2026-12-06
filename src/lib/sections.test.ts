import { describe, expect, it } from "vitest";
import { insertSection } from "./sections";
import { sheetLines } from "./chordSheet";

const lyric = (text: string, start_ms: number, end_ms: number) => ({
  text,
  start_ms,
  end_ms,
});
const chord = (label: string, start_ms: number) => ({
  start_ms,
  end_ms: start_ms + 1000,
  label,
  root: 0,
  quality: null,
  score: 1,
  evidence_kind: "user",
  engine_version: "t",
});

describe("secciones instrumentales", () => {
  it("inserta ordenada con encabezado y notas, y numera las repetidas", () => {
    const base = [lyric("hola mundo", 10000, 14000)];
    const first = insertSection(base, [], "SOLO", 0, 8000, 60000);
    if (typeof first === "string") throw new Error(first);
    expect(first.lyrics[0].text).toBe("SOLO\n♪ ♪ ♪ ♪");
    expect(first.index).toBe(0);
    const second = insertSection(first.lyrics, [], "SOLO", 20000, 28000, 60000);
    if (typeof second === "string") throw new Error(second);
    expect(second.lyrics[2].text.startsWith("SOLO 2\n")).toBe(true);
  });

  it("rechaza tramos que se cruzan con la letra o salen de la canción", () => {
    const base = [lyric("hola mundo", 10000, 14000)];
    expect(typeof insertSection(base, [], "RIFF", 9000, 11000, 60000)).toBe(
      "string",
    );
    expect(typeof insertSection(base, [], "RIFF", 50000, 70000, 60000)).toBe(
      "string",
    );
  });

  it("los acordes del tramo caen sobre las notas y el encabezado es sección", () => {
    const chords = [chord("Am", 0), chord("G", 2000), chord("F", 4000)];
    const r = insertSection([], chords, "INTRO", 0, 8000, 60000);
    if (typeof r === "string") throw new Error(r);
    const lines = sheetLines(r.lyrics, chords);
    expect(lines[0].kind).toBe("section");
    const placed = lines.flatMap((l) => l.words.flatMap((w) => w.chords));
    expect(placed.map((c) => c.label)).toEqual(["Am", "G", "F"]);
  });
});
