import { describe, expect, it } from "vitest";
import { applyLyricText, lyricsToText } from "./lyricText";
import { validateEdits } from "./timeline";
import type { ChordSegment, LyricSegment } from "./types";

const lyric = (
  start_ms: number,
  end_ms: number,
  text: string,
): LyricSegment => ({
  start_ms,
  end_ms,
  text,
  words: [],
});
const chord = (
  label: string,
  anchor: ChordSegment["lyric_anchor"],
): ChordSegment => ({
  start_ms: 0,
  end_ms: 1000,
  root: null,
  quality: null,
  label,
  score: 1,
  evidence_kind: "manual",
  engine_version: "x",
  lyric_anchor: anchor,
});
const old = [lyric(0, 2000, "Hola mundo"), lyric(2000, 4000, "Adiós amigo")];

describe("edición del texto de la letra", () => {
  it("sin cambios conserva tiempos y posiciones", () => {
    const out = applyLyricText(
      old,
      [chord("C", { lyric_index: 1, char_index: 3 })],
      lyricsToText(old),
      10000,
    )!;
    expect(out.lyrics.map((l) => [l.start_ms, l.end_ms])).toEqual([
      [0, 2000],
      [2000, 4000],
    ]);
    expect(out.chords[0].lyric_anchor).toEqual({
      lyric_index: 1,
      char_index: 3,
    });
  });
  it("corregir una palabra mantiene el intervalo y traslada la sílaba", () => {
    const out = applyLyricText(
      old,
      [chord("C", { lyric_index: 0, char_index: 5 })],
      "Hola mundo\nAdiós queridos amigos",
      10000,
    )!;
    expect(out.lyrics[1]).toMatchObject({
      start_ms: 2000,
      end_ms: 4000,
      text: "Adiós queridos amigos",
    });
    const moved = applyLyricText(
      old,
      [chord("C", { lyric_index: 0, char_index: 5 })],
      "Hola, mundo\nAdiós amigo",
      10000,
    )!;
    expect(moved.chords[0].lyric_anchor).toEqual({
      lyric_index: 0,
      char_index: 6,
    });
  });
  it("un renglón nuevo toma tiempo del hueco y la letra sigue válida", () => {
    const out = applyLyricText(
      old,
      [],
      "Hola mundo\nNuevo renglón\nAdiós amigo",
      10000,
    )!;
    expect(out.lyrics).toHaveLength(3);
    expect(validateEdits(10000, out.lyrics, [])).toBeNull();
    expect(out.lyrics[0]).toMatchObject({ start_ms: 0 });
    expect(out.lyrics[2]).toMatchObject({ start_ms: 2100, end_ms: 4000 });
  });
  it("quitar un renglón suelta los acordes que tenía", () => {
    const out = applyLyricText(
      old,
      [chord("G", { lyric_index: 0, char_index: 0 })],
      "Adiós amigo",
      10000,
    )!;
    expect(out.chords[0].lyric_anchor).toBeNull();
    expect(out.lyrics).toHaveLength(1);
  });
  it("escribir letra en una canción sin letra la reparte en la duración", () => {
    const out = applyLyricText(
      [],
      [],
      "Una línea\nOtra línea más larga",
      8000,
    )!;
    expect(validateEdits(8000, out.lyrics, [])).toBeNull();
    expect(out.lyrics[0].start_ms).toBe(0);
    expect(out.lyrics[1].end_ms).toBe(8000);
  });
});
