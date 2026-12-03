import { describe, expect, it } from "vitest";
import type { Note } from "../shared/model";
import { barAt, bassLabel, noteVisible } from "./roles";

const note = (over: Partial<Note>): Note => ({
  id: "n",
  song_id: "s",
  role: "bateria",
  kind: "corte",
  text: "x",
  at_ms: 0,
  shared: true,
  created_at: 0,
  updated_at: 0,
  ...over,
});

describe("roles", () => {
  it("muestra a cada rol sus notas y las compartidas que le tocan", () => {
    expect(noteVisible(note({}), "guitarra")).toBe(true);
    expect(noteVisible(note({ kind: "efecto" }), "guitarra")).toBe(false);
    expect(noteVisible(note({ kind: "efecto", role: "teclas" }), "teclas")).toBe(true);
    expect(noteVisible(note({ kind: "banco", role: "teclas" }), "voz")).toBe(false);
    expect(noteVisible(note({ shared: false }), "voz")).toBe(false);
    expect(noteVisible(note({ shared: false }), "bateria")).toBe(true);
  });
  it("da al bajo la nota de bajo del acorde", () => {
    expect(bassLabel("Am7")).toBe("A");
    expect(bassLabel("C/E")).toBe("E");
    expect(bassLabel("F#m")).toBe("F#");
    expect(bassLabel("Bbmaj7")).toBe("Bb");
    expect(bassLabel("N")).toBe("N");
  });
  it("numera compases desde el desfase del pulso", () => {
    const p = { transpose: 0, capo: 0, prefer_flats: false, bpm: 120, beats_per_bar: 4, beat_offset_ms: 500 };
    expect(barAt(0, p)).toBe(1);
    expect(barAt(2499, p)).toBe(1);
    expect(barAt(2500, p)).toBe(2);
    expect(barAt(0, { ...p, bpm: null })).toBeNull();
  });
});
