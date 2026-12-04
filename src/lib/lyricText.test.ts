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
  it("un renglón nuevo queda entre sus vecinos y la letra sigue válida", () => {
    const out = applyLyricText(
      old,
      [],
      "Hola mundo\nNuevo renglón\nAdiós amigo",
      10000,
    )!;
    expect(out.lyrics).toHaveLength(3);
    expect(validateEdits(10000, out.lyrics, [])).toBeNull();
    expect(out.lyrics[0].start_ms).toBe(0);
    expect(out.lyrics[2].end_ms).toBe(4000);
  });
  it("quitar un renglón deja los acordes sobre lo que sigue existiendo", () => {
    const out = applyLyricText(
      old,
      [chord("G", { lyric_index: 1, char_index: 0 })],
      "Adiós amigo",
      10000,
    )!;
    expect(out.lyrics).toHaveLength(1);
    expect(out.chords[0].lyric_anchor).toEqual({
      lyric_index: 0,
      char_index: 0,
    });
  });
  it("separar en versos una letra escrita como prosa no desfasa los acordes", () => {
    const prose = [
      lyric(
        0,
        20000,
        "Cariño mío tan dentro de mi pecho tan guardado en silencio",
      ),
    ];
    const text = "Cariño mío\ntan dentro de mi pecho\ntan guardado en silencio";
    const at = (word: string) => {
      const c = prose[0].text.indexOf(word);
      return {
        lyric_index: 0,
        char_index: Array.from(prose[0].text.slice(0, c)).length,
      };
    };
    const chords = [
      { ...chord("Am", at("tan dentro")), start_ms: 4000 },
      { ...chord("C", at("guardado")), start_ms: 12000 },
    ];
    const out = applyLyricText(prose, chords, text, 20000)!;
    expect(validateEdits(20000, out.lyrics, [])).toBeNull();
    expect(out.lyrics.map((l) => l.text)).toEqual(text.split("\n"));
    // Cada acorde sigue sobre las mismas letras, ahora en su propio verso.
    expect(out.chords[0].lyric_anchor).toEqual({
      lyric_index: 1,
      char_index: 0,
    });
    expect(out.chords[1].lyric_anchor).toEqual({
      lyric_index: 2,
      char_index: 4,
    });
    // Los versos conservan un orden y una duración razonables, no 1 ms.
    expect(out.lyrics[1].start_ms).toBeGreaterThan(out.lyrics[0].start_ms);
    expect(out.lyrics[2].end_ms - out.lyrics[2].start_ms).toBeGreaterThan(2000);
  });
  it("los acordes sin posición fija se atan a la sílaba al reescribir", () => {
    const out = applyLyricText(
      old,
      [{ ...chord("D", null), start_ms: 2500, end_ms: 3000 }],
      "Hola mundo\nAdiós\namigo",
      10000,
    )!;
    expect(out.chords[0].lyric_anchor).not.toBeNull();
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
