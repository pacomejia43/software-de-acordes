import { describe, expect, it } from "vitest";
import {
  alignLyrics,
  chordAnchor,
  chordColumns,
  chordWordText,
  sheetLines,
  wordSpans,
} from "./chordSheet";
import type { ChordSegment, LyricSegment } from "./types";
import example from "../../fixtures/chord-rows.json";
import complete from "../../fixtures/complete-phrase.json";
import clean from "../../fixtures/clean-chords.json";
import repeatedFm from "../../fixtures/repeated-fm.json";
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
      ["sé", ["F"]],
      ["que", []],
      ["sucedió,", ["Gm"]],
    ],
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

it("keeps complete phrases and writes a sustained chord only at its onset", () => {
  const snapshot = JSON.stringify(example);
  const rows = sheetLines(example.lyrics, example.chords);
  expect(rows.map((r) => r.text)).toEqual(example.expected_rows);
  expect(
    rows.map((r) => r.words.flatMap((w) => w.chords.map((c) => c.label))),
  ).toEqual([["C", "Em"], ["F"]]);
  expect(JSON.stringify(example)).toBe(snapshot);
});

it("keeps a phrase together through an interval without a chord", () => {
  const rows = sheetLines(example.lyrics, [
    chord(0, 2000, "C"),
    chord(4000, 8000, "Em"),
  ]);
  expect(rows.map((r) => r.text)).toEqual([
    "Hoy canto y sigo",
    "con mi guitarra",
  ]);
  expect(rows[0].words.flatMap((w) => w.chords.map((c) => c.label))).toEqual([
    "C",
  ]);
});

it("moves a manual chord position without breaking the phrase", () => {
  const rows = sheetLines(example.lyrics, [
    chord(0, 4000, "C"),
    {
      ...chord(4000, 8000, "Em"),
      lyric_anchor: { lyric_index: 0, char_index: 10 },
    },
  ]);
  expect(rows.map((r) => r.text)).toEqual([
    "Hoy canto y sigo",
    "con mi guitarra",
  ]);
  expect(rows[0].words[2].chords.map((c) => c.label)).toEqual(["Em"]);
});

it("shows one sustained chord instead of consecutive duplicate labels", () => {
  const rows = sheetLines(
    [lyric],
    [chord(0, 3000, "C"), chord(3000, 8000, "C")],
  );
  expect(rows.map((r) => r.text)).toEqual([lyric.text]);
  expect(rows[0].words.flatMap((w) => w.chords.map((c) => c.label))).toEqual([
    "C",
  ]);
});

it("does not rewrite the previous phrase's chord after a brief ambiguous interruption", () => {
  const snapshot = JSON.stringify(clean);
  const rows = sheetLines(clean.lyrics, clean.chords);
  expect(rows.map((r) => r.text)).toEqual(["Antes", "Está sola como ayer"]);
  expect(rows[1].words.flatMap((w) => w.chords.map((c) => c.label))).toEqual(
    clean.expected_row_labels,
  );
  expect(rows[1].words[0].chords.map((c) => c.label)).toEqual(["Em"]);
  expect(JSON.stringify(clean)).toBe(snapshot);
});

it("shows one Fm across a long uncertain interval without repeating it on the next phrase", () => {
  const snapshot = JSON.stringify(repeatedFm);
  const rows = sheetLines(repeatedFm.lyrics, repeatedFm.chords);
  expect(
    rows.map((r) => r.words.flatMap((w) => w.chords.map((c) => c.label))),
  ).toEqual(repeatedFm.expected_row_labels);
  expect(rows[0].words[4].chords.map((c) => c.label)).toEqual(["Fm"]);
  expect(rows[0].words[5].chords).toEqual([]);
  expect(JSON.stringify(repeatedFm)).toBe(snapshot);
});

it("never duplicates a word when several changes land inside it", () => {
  const rows = sheetLines(example.lyrics, [
    chord(0, 500, "C"),
    chord(500, 2000, "F"),
    chord(2000, 8000, "Fm"),
  ]);
  expect(rows.map((r) => r.text)).toEqual([
    "Hoy canto y sigo",
    "con mi guitarra",
  ]);
  expect(rows[0].words[0].chords.map((c) => c.label)).toEqual(["C", "F"]);
});

it("keeps all manual anchors on a complete phrase without word times", () => {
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
  expect(rows.map((r) => r.text)).toEqual([lyric.text]);
  expect(rows[0].words.flatMap((w) => w.chords.map((c) => c.label))).toEqual([
    "Bb",
    "F",
    "Gm",
  ]);
});

it.each(["lyrics", "fragments"] as const)(
  "keeps the four changes together for %s",
  (key) => {
    const rows = sheetLines(complete[key], complete.chords);
    expect(rows.map((r) => r.text)).toEqual([complete.expected_row]);
    expect(rows[0].words.flatMap((w) => w.chords.map((c) => c.label))).toEqual([
      "Em",
      "F",
      "Fm",
      "C",
    ]);
  },
);

it.each([
  { labels: ["Am", "Dm", "E"], positions: [0, 2, 4] },
  { labels: ["Bm", "G", "D", "A", "F#"], positions: [0, 1, 2, 4, 6] },
])("uses the same full-phrase format for $labels", ({ labels, positions }) => {
  const text = "Hoy miro la luna desde mi ventana";
  const spans = wordSpans(text);
  const changes = labels.map((label, i) => ({
    ...chord(positions[i] * 1000, (positions[i + 1] ?? 7) * 1000, label),
    lyric_anchor: {
      lyric_index: 0,
      char_index: spans[positions[i]].start_char,
    },
  }));
  const rows = sheetLines([{ text, start_ms: 0, end_ms: 7000 }], changes);
  expect(rows.map((r) => r.text)).toEqual([text]);
  expect(rows[0].words.flatMap((w) => w.chords.map((c) => c.label))).toEqual(
    labels,
  );
});

it("preserves short phrases separated by punctuation, pauses or explicit line breaks", () => {
  const rows = sheetLines(
    [
      { text: "Vuelve.", start_ms: 0, end_ms: 1000 },
      { text: "conmigo", start_ms: 1000, end_ms: 2000 },
      { text: "ahora", start_ms: 4000, end_ms: 5000 },
      { text: "primera línea\nsegunda línea", start_ms: 6000, end_ms: 8000 },
    ],
    [],
  );
  expect(rows.map((r) => r.text)).toEqual([
    "Vuelve.",
    "conmigo",
    "ahora",
    "primera línea",
    "segunda línea",
  ]);
});

describe("chordWordText", () => {
  const lyrics = [
    {
      start_ms: 0,
      end_ms: 4000,
      text: "Perfume de mujer, en mi piel",
      words: [],
    },
  ];
  const base = {
    start_ms: 0,
    end_ms: 1000,
    root: null,
    quality: null,
    label: "Am",
    score: 1,
    evidence_kind: "manual",
    engine_version: "t",
  };
  it("returns the manually anchored word without punctuation", () => {
    const word = chordWordText(
      { ...base, lyric_anchor: { lyric_index: 0, char_index: 13 } },
      lyrics,
    );
    expect(word).toBe("mujer");
  });
  it("finds the word from timing when there is no anchor", () => {
    expect(chordWordText({ ...base, start_ms: 0 }, lyrics)).toBe("Perfume");
  });
  it("has no word for N or outside the lyrics", () => {
    expect(chordWordText({ ...base, label: "N" }, lyrics)).toBeNull();
    expect(
      chordWordText({ ...base, start_ms: 9000, end_ms: 9500 }, lyrics),
    ).toBeNull();
  });
});

describe("acordes atados a la sílaba y al segundo", () => {
  const phrase: LyricSegment = {
    start_ms: 0,
    end_ms: 10000,
    text: "Qué casualidad que la vida",
    words: [],
  };
  const pinned = (start_ms: number, label: string, char_index: number) => ({
    ...chord(start_ms, start_ms + 1000, label),
    lyric_anchor: { lyric_index: 0, char_index },
  });
  it("coloca el acorde sobre la sílaba exacta dentro de la palabra", () => {
    const [line] = sheetLines([phrase], [pinned(0, "C", 10)]);
    const word = line.words.find((w) => w.text === "casualidad")!;
    expect(word.offsets).toEqual([6]);
    expect(chordColumns(word)).toEqual({ gaps: [6], width: 7 });
  });
  it("varios acordes en una palabra salen en orden de sílaba", () => {
    const [line] = sheetLines(
      [phrase],
      [pinned(1000, "G", 12), pinned(0, "C", 5)],
    );
    const word = line.words.find((w) => w.text === "casualidad")!;
    expect(word.chords.map((c) => c.label)).toEqual(["C", "G"]);
    expect(word.offsets).toEqual([1, 8]);
  });
  it("la letra cae justo en el segundo del acorde, ni antes ni después", () => {
    const aligned = alignLyrics(
      [phrase],
      [pinned(3000, "C", 4), pinned(7000, "G", 19)],
    )[0];
    const at = (char: number) =>
      aligned.words!.find((w) => w.start_char === char)!.start_ms;
    expect(at(4)).toBe(3000);
    expect(at(19)).toBe(7000);
    expect(at(4)).toBeLessThan(at(15));
    expect(at(15)).toBeLessThan(at(19));
  });
  it("sin acordes fijados no toca la letra", () => {
    const lyrics = [phrase];
    expect(alignLyrics(lyrics, [chord(0, 1000, "C")])).toBe(lyrics);
  });
});
