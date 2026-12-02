import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { it, expect } from "vitest";
import { ChordSheet } from "../components/ChordSheet";
import example from "../../fixtures/chord-rows.json";
import clean from "../../fixtures/clean-chords.json";
it("marks the current lyric independently from the chord timeline", () => {
  const lyrics = [
    { start_ms: 0, end_ms: 1000, text: "Primera frase." },
    { start_ms: 1000, end_ms: 2000, text: "Segunda frase." },
  ];
  const markup = renderToStaticMarkup(
    createElement(ChordSheet, {
      lyrics,
      chords: [],
      time: 1500,
      onSeek: () => {},
    }),
  );
  expect(markup).toMatch(/data-lyric-index="1"[^>]*aria-current="true"/);
  expect(markup).not.toMatch(/data-lyric-index="0"[^>]*aria-current="true"/);
});

it("keeps the single displayed chord active throughout its brief uncertain gap", () => {
  const markup = renderToStaticMarkup(
    createElement(ChordSheet, {
      lyrics: clean.lyrics,
      chords: clean.chords,
      time: 1800,
      onSeek: () => {},
    }),
  );
  expect(markup).toContain('class="active" aria-label="Acorde C sobre Está"');
  expect(markup.match(/data-current-chord="true"/g)).toHaveLength(1);
  expect(markup).toContain(
    'aria-label="Acorde C sobre Está" data-chord="C" aria-current="true"',
  );
  expect(markup).toContain('data-chord-row="C Em F Fm C"');
});

it("marks one current chord in instrumental passages too", () => {
  const markup = renderToStaticMarkup(
    createElement(ChordSheet, {
      lyrics: [],
      chords: clean.chords,
      time: 1800,
      onSeek: () => {},
    }),
  );
  expect(markup.match(/data-current-chord="true"/g)).toHaveLength(1);
  expect(markup).toContain('aria-label="Acorde instrumental C, 0:00"');
});

it("follows the full phrase including its sustained chord", () => {
  const markup = renderToStaticMarkup(
    createElement(ChordSheet, {
      lyrics: example.lyrics,
      chords: example.chords,
      time: 4500,
      onSeek: () => {},
    }),
  );
  const current = (markup.match(/<div[^>]*data-chord-row[^>]*>/g) ?? []).filter(
    (tag) => tag.includes('aria-current="true"'),
  );
  expect(current).toHaveLength(1);
  expect(current[0]).toContain('data-chord-row="Em F"');
});
