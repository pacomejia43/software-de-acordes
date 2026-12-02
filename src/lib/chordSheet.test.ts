import { expect, it } from "vitest";
import { chordAnchor, sheetLines, wordSpans } from "./chordSheet";
import type { ChordSegment, LyricSegment } from "./types";
import example from "../../fixtures/chord-rows.json";
const chord = (
  start_ms: number,
  end_ms: number,
  label: string,
): ChordSegment => ({
  start_ms,
  end_ms,
  label,
  root: null,
  quality: null,
  score: 0.8,
  evidence_kind: "harmonic",
  engine_version: "test",
});
const lyric: LyricSegment = {
  start_ms: 0,
  end_ms: 8000,
  text: "Yo no sé que sucedió,",
  words: [
    { text: "Yo", start_ms: 0, end_ms: 500, start_char: 0, end_char: 2 },
    { text: "no", start_ms: 500, end_ms: 1500, start_char: 3, end_char: 5 },
    { text: "sé", start_ms: 1500, end_ms: 3000, start_char: 6, end_char: 8 },
    { text: "que", start_ms: 3000, end_ms: 4500, start_char: 9, end_char: 12 },
    {
      text: "sucedió,",
      start_ms: 4500,
      end_ms: 8000,
      start_char: 13,
      end_char: 21,
    },
  ],
};
it("anchors each change above the corresponding timed word", () => {
  const chords = [
    chord(0, 1500, "Bb"),
    chord(1500, 4500, "F"),
    chord(4500, 8000, "Gm"),
  ];
  expect(chords.map((c) => chordAnchor(c, [lyric])?.char_index)).toEqual([
    0, 6, 13,
  ]);
  const rows = sheetLines([lyric], chords);
  expect(
    rows.map((row) =>
      row.words.map((w) => [w.text, w.chords.map((c) => c.label)]),
    ),
  ).toEqual([
    [
      ["Yo", ["Bb"]],
      ["no", []],
    ],
    [
      ["sé", ["F"]],
      ["que", []],
    ],
    [["sucedió,", ["Gm"]]],
  ]);
});
it("manual anchors override the automatic position and use Unicode code points", () => {
  const c = {
    ...chord(1500, 4500, "F"),
    lyric_anchor: { lyric_index: 0, char_index: 3 },
  };
  expect(chordAnchor(c, [lyric])?.char_index).toBe(3);
  expect(wordSpans("🎵 canción sé").map((w) => w.start_char)).toEqual([
    0, 2, 10,
  ]);
});
it("preserves stanza breaks and section labels", () => {
  const lines = sheetLines(
    [{ start_ms: 0, end_ms: 8000, text: "CORO\n\nPero me voy," }],
    [],
  );
  expect(lines.map((l) => l.kind)).toEqual(["section", "blank", "lyric"]);
  expect(lines[2].words.map((w) => w.text)).toEqual(["Pero", "me", "voy,"]);
});
it("keeps intro chords away from lyrics when they end before the singer enters", () => {
  expect(
    chordAnchor(chord(0, 2000, "C"), [
      { start_ms: 4000, end_ms: 8000, text: "Primera frase" },
    ]),
  ).toBeNull();
});

it("splits within a phrase and joins words across Whisper phrases for the same chord", () => {
  const snapshot = JSON.stringify(example);
  const rows = sheetLines(example.lyrics, example.chords);
  expect(rows.map((r) => r.text)).toEqual(example.expected_rows);
  expect(
    rows.map((r) => r.words.flatMap((w) => w.chords.map((c) => c.label))),
  ).toEqual([["C"], ["Em"], ["F"]]);
  expect(JSON.stringify(example)).toBe(snapshot);
});

it("ends a chord row at its end time even when the next chord starts later", () => {
  const rows = sheetLines(example.lyrics, [
    chord(0, 2000, "C"),
    chord(4000, 8000, "Em"),
  ]);
  expect(rows.map((r) => r.text)).toEqual([
    "Hoy canto",
    "y sigo",
    "con mi guitarra",
  ]);
  expect(rows[1].words.every((w) => w.chords.length === 0)).toBe(true);
});

it("lets a manual word position move the row boundary", () => {
  const rows = sheetLines(example.lyrics, [
    chord(0, 4000, "C"),
    {
      ...chord(4000, 8000, "Em"),
      lyric_anchor: { lyric_index: 0, char_index: 10 },
    },
  ]);
  expect(rows.map((r) => r.text)).toEqual([
    "Hoy canto",
    "y sigo con mi guitarra",
  ]);
});

it("keeps separately timed repetitions of a chord on separate rows", () => {
  const rows = sheetLines(
    [lyric],
    [chord(0, 3000, "C"), chord(3000, 8000, "C")],
  );
  expect(rows.map((r) => r.text)).toEqual(["Yo no sé", "que sucedió,"]);
});

it("never duplicates a word when several changes land inside it", () => {
  const rows = sheetLines(example.lyrics, [
    chord(0, 500, "C"),
    chord(500, 2000, "F"),
    chord(2000, 8000, "Fm"),
  ]);
  expect(rows.map((r) => r.text)).toEqual([
    "Hoy canto",
    "y sigo con mi guitarra",
  ]);
  expect(rows[0].words[0].chords.map((c) => c.label)).toEqual(["C", "F"]);
});

it("uses adjacent manual anchors rather than approximate timing when word times are absent", () => {
  const rows = sheetLines(
    [{ ...lyric, words: [] }],
    [
      {
        ...chord(0, 1500, "Bb"),
        lyric_anchor: { lyric_index: 0, char_index: 0 },
      },
      {
        ...chord(1500, 4500, "F"),
        lyric_anchor: { lyric_index: 0, char_index: 6 },
      },
      {
        ...chord(4500, 8000, "Gm"),
        lyric_anchor: { lyric_index: 0, char_index: 13 },
      },
    ],
  );
  expect(rows.map((r) => r.text)).toEqual(["Yo no", "sé que", "sucedió,"]);
});
