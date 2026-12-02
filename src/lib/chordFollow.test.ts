import { it, expect } from "vitest";
import { currentChordPosition, scrollForChord } from "./chordFollow";
import { readableChords } from "./chordDisplay";
import { sheetLines } from "./chordSheet";
import { activeAt } from "./timeline";
import clean from "../../fixtures/clean-chords.json";
import complete from "../../fixtures/complete-phrase.json";

it("keeps following a held chord at its original position across phrase boundaries", () => {
  const chords = readableChords(clean.chords);
  const rows = sheetLines(clean.lyrics, chords);
  expect(currentChordPosition(rows, activeAt(chords, 900), 900)).toEqual({
    line: 0,
    word: 0,
    chord: 0,
  });
  expect(currentChordPosition(rows, activeAt(chords, 1100), 1100)).toEqual({
    line: 0,
    word: 0,
    chord: 0,
  });
  expect(currentChordPosition(rows, activeAt(chords, 1800), 1800)).toEqual({
    line: 0,
    word: 0,
    chord: 0,
  });
});

it("follows individual changes inside the same word and leaves rests unmarked", () => {
  const chords = readableChords(complete.chords);
  const rows = sheetLines(complete.lyrics, chords);
  expect(currentChordPosition(rows, activeAt(chords, 1000), 1000)).toEqual({
    line: 0,
    word: 0,
    chord: 0,
  });
  expect(currentChordPosition(rows, activeAt(chords, 1800), 1800)).toEqual({
    line: 0,
    word: 0,
    chord: 1,
  });
  expect(currentChordPosition(rows, undefined, 8000)).toBeNull();
  const rest = { ...chords[0], label: "N" };
  expect(currentChordPosition(rows, rest, 1000)).toBeNull();
});

const viewport = {
  left: 100,
  top: 200,
  width: 600,
  height: 300,
  scrollLeft: 0,
  scrollTop: 0,
  scrollWidth: 2400,
  scrollHeight: 2000,
};
it("keeps the viewport still while the current chord is comfortably visible", () => {
  expect(
    scrollForChord(viewport, { left: 200, top: 260, width: 30, height: 25 }),
  ).toBeNull();
});
it("reveals a later phrase vertically without moving horizontally", () => {
  const result = scrollForChord(viewport, {
    left: 200,
    top: 1200,
    width: 30,
    height: 25,
  });
  expect(result?.top).toBeGreaterThan(700);
  expect(result?.left).toBe(0);
});
it("reveals later changes on a long row without moving vertically", () => {
  const result = scrollForChord(viewport, {
    left: 1900,
    top: 260,
    width: 30,
    height: 25,
  });
  expect(result?.left).toBeGreaterThan(1400);
  expect(result?.top).toBe(0);
});
it("returns to the beginning on a backwards seek and clamps to actual scroll limits", () => {
  expect(
    scrollForChord(
      { ...viewport, scrollLeft: 1700, scrollTop: 1600 },
      { left: -1600, top: -1400, width: 20, height: 25 },
    ),
  ).toEqual({ left: 0, top: 0 });
  const last = scrollForChord(viewport, {
    left: 4000,
    top: 5000,
    width: 20,
    height: 25,
  });
  expect(last).toEqual({ left: 1800, top: 1700 });
  expect(
    scrollForChord(
      { ...viewport, height: 0 },
      { left: 4000, top: 5000, width: 20, height: 25 },
    ),
  ).toBeNull();
});
