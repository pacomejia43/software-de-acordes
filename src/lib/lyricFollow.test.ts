import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { it, expect } from "vitest";
import { ChordSheet } from "../components/ChordSheet";
it("marks the current lyric independently from the chord timeline", () => {
  const lyrics = [
    { start_ms: 0, end_ms: 1000, text: "Primera frase" },
    { start_ms: 1000, end_ms: 2000, text: "Segunda frase" },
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
