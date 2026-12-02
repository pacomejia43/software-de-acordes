import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { it, expect } from "vitest";
import { ChordSheet } from "../components/ChordSheet";
import example from "../../fixtures/chord-rows.json";
import clean from "../../fixtures/clean-chords.json";
import repeatedFm from "../../fixtures/repeated-fm.json";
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
  expect(markup).toContain('class="active" aria-label="Acorde C sobre Antes"');
  expect(markup.match(/data-current-chord="true"/g)).toHaveLength(1);
  expect(markup).toContain(
    'aria-label="Acorde C sobre Antes" data-chord="C" aria-current="true"',
  );
  expect(markup).toContain('data-chord-row="Em F Fm C"');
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
  expect(current[0]).toContain('data-chord-row="F"');
});

it("highlights the original Fm after long uncertainty without inventing a chord during the unknown span", () => {
  for (const time of [7200, 8900, 9050, 8000]) {
    const markup = renderToStaticMarkup(
      createElement(ChordSheet, {
        lyrics: repeatedFm.lyrics,
        chords: repeatedFm.chords,
        time,
        onSeek: () => {},
      }),
    );
    expect(markup.match(/data-chord="Fm"/g)).toHaveLength(1);
    expect(markup.match(/data-current-chord="true"/g) ?? []).toHaveLength(
      time === 8000 ? 0 : 1,
    );
    if (time !== 8000)
      expect(markup).toContain(
        'class="active" aria-label="Acorde Fm sobre el"',
      );
  }
});

it("does not repeat the same instrumental chord after uncertainty", () => {
  const markup = renderToStaticMarkup(
    createElement(ChordSheet, {
      lyrics: [],
      chords: repeatedFm.chords,
      time: 8900,
      onSeek: () => {},
    }),
  );
  expect(markup.match(/data-chord="Fm"/g)).toHaveLength(1);
  expect(markup).toContain(
    'class="active" aria-label="Acorde instrumental Fm, 0:07"',
  );
});
