import { describe, expect, it } from "vitest";
import {
  GUITAR_CHORDS,
  findGuitarChord,
  songChordLabels,
} from "./guitarChords";

describe("banco de guitarra", () => {
  it("incluye las posiciones reconocibles de la referencia", () => {
    for (const [label, frets] of [
      ["F", [1, 3, 3, 2, 1, 1]],
      ["Fm", [1, 3, 3, 1, 1, 1]],
      ["C", [-1, 3, 2, 0, 1, 0]],
      ["Em", [0, 2, 2, 0, 0, 0]],
      ["G", [3, 2, 0, 0, 0, 3]],
      ["Dm", [-1, -1, 0, 2, 3, 1]],
      ["Cmaj7", [-1, 3, 2, 0, 0, 0]],
    ] as const) {
      expect(findGuitarChord(label)?.voicings[0].frets).toEqual(frets);
    }
  });

  it("resuelve bemoles, símbolos Unicode y nombres en español sin perder el tipo", () => {
    expect(findGuitarChord("B♭m")?.id).toBe("A#m");
    expect(findGuitarChord(" Sol♯ menor ")?.id).toBe("G#m");
    expect(findGuitarChord("Sib")?.id).toBe("A#");
    expect(findGuitarChord("Do mayor")?.id).toBe("C");
    expect(findGuitarChord("C:min")?.id).toBe("Cm");
    expect(findGuitarChord("C:maj")?.id).toBe("C");
    expect(findGuitarChord("CM7")?.id).toBe("Cmaj7");
    expect(findGuitarChord("Cm7")?.id).toBe("Cm7");
    expect(findGuitarChord("Csus2")?.id).toBe("Csus2");
    expect(findGuitarChord("Dsus")?.id).toBe("Dsus4");
    expect(findGuitarChord("A9")?.id).toBe("A9");
    expect(findGuitarChord("CM9")?.id).toBe("Cmaj9");
    expect(findGuitarChord("Am6")?.id).toBe("Am6");
    expect(findGuitarChord("Bdim")?.id).toBe("Bdim");
    expect(findGuitarChord("G+")?.id).toBe("Gaug");
    expect(findGuitarChord("Ebdim7")?.id).toBe("D#dim7");
    expect(findGuitarChord("C♯")?.id).toBe("C#");
    expect(findGuitarChord("Cb")?.id).toBe("B");
    expect(findGuitarChord("B#")?.id).toBe("C");
    expect(findGuitarChord("Re bemol menor")?.id).toBe("C#m");
    expect(findGuitarChord("Sol bemol")?.id).toBe("F#");
    expect(findGuitarChord("La sostenido")?.id).toBe("A#");
    expect(findGuitarChord("DO MAYOR")?.id).toBe("C");
  });

  it("no inventa digitaciones para inversiones, extensiones o silencio", () => {
    for (const label of [
      "N",
      "",
      "C/E",
      "Cm7b5",
      "Csus4/G",
      "C13",
      "Amigo",
      "C basura",
    ])
      expect(findGuitarChord(label)).toBeUndefined();
  });

  it("deduplica aliases en orden de aparición y conserva acordes sin diagrama", () => {
    expect(
      songChordLabels(["F", "N", "Fm", "F", "Bb", "A#", "C/E", "C/E", " "]),
    ).toEqual(["F", "Fm", "Bb", "C/E"]);
  });

  it("cada posición produce notas de su acorde y una digitación coherente", () => {
    const tuning = [4, 9, 2, 7, 11, 4];
    const intervals: Record<string, number[]> = {
      major: [0, 4, 7],
      minor: [0, 3, 7],
      "7": [0, 4, 7, 10],
      maj7: [0, 4, 7, 11],
      m7: [0, 3, 7, 10],
      "6": [0, 4, 7, 9],
      m6: [0, 3, 7, 9],
      "9": [0, 4, 7, 10, 14],
      m9: [0, 3, 7, 10, 14],
      maj9: [0, 4, 7, 11, 14],
      add9: [0, 4, 7, 14],
      sus2: [0, 2, 7],
      sus4: [0, 5, 7],
      dim: [0, 3, 6],
      dim7: [0, 3, 6, 9],
      aug: [0, 4, 8],
    };
    expect(GUITAR_CHORDS).toHaveLength(192);
    expect(new Set(GUITAR_CHORDS.map((c) => c.id)).size).toBe(192);
    for (const chord of GUITAR_CHORDS) {
      expect(chord.voicings.length).toBeGreaterThanOrEqual(2);
      for (const shape of chord.voicings) {
        expect(shape.frets).toHaveLength(6);
        expect(shape.fingers).toHaveLength(6);
        const actual = [
          ...new Set(
            shape.frets.flatMap((fret, s) =>
              fret < 0 ? [] : [(tuning[s] + fret) % 12],
            ),
          ),
        ].sort((a, b) => a - b);
        const expected = intervals[chord.quality]
          .map((n) => (n + chord.root) % 12)
          .sort((a, b) => a - b);
        expect(
          actual.every((n) => expected.includes(n)),
          `${chord.id}: ${shape.frets}`,
        ).toBe(true);
        // The fifth may be omitted in seventh voicings, as in the open C7.
        const required = intervals[chord.quality]
          .filter((n) => expected.length === 3 || n !== 7)
          .map((n) => (n + chord.root) % 12);
        expect(
          required.every((n) => actual.includes(n)),
          `${chord.id}: ${shape.frets}`,
        ).toBe(true);
        for (let s = 0; s < 6; s++) {
          expect(shape.fingers[s], chord.id).toBeGreaterThanOrEqual(
            shape.frets[s] > 0 ? 1 : 0,
          );
          expect(shape.fingers[s]).toBeLessThanOrEqual(
            shape.frets[s] > 0 ? 4 : 0,
          );
        }
        for (const barre of shape.barres) {
          expect(barre.to).toBeGreaterThan(barre.from);
          for (let s = barre.from; s <= barre.to; s++)
            expect(shape.frets[s]).toBeGreaterThanOrEqual(barre.fret);
        }
      }
    }
  });
});
