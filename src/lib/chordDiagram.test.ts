import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ChordDiagram } from "../components/ChordDiagram";
import { ChordBankDialog } from "../components/ChordBankDialog";
import { SongChordDiagrams } from "../components/SongChordDiagrams";
import { findGuitarChord } from "./guitarChords";

it("describe cuerdas apagadas, cuerdas al aire, dedos y cejillas", () => {
  const c = findGuitarChord("C")!;
  const markup = renderToStaticMarkup(
    createElement(ChordDiagram, { label: "C", voicing: c.voicings[0] }),
  );
  expect(markup).toContain("sexta cuerda: no tocar");
  expect(markup).toContain("tercera cuerda: al aire");
  expect(markup).toContain("quinta cuerda: traste 3, dedo 3");
  const f = findGuitarChord("F")!;
  expect(
    renderToStaticMarkup(
      createElement(ChordDiagram, { label: "F", voicing: f.voicings[0] }),
    ),
  ).toContain('data-barre="1"');
});

it("no muestra una ficha de otro acorde cuando se busca uno sin diagrama", () => {
  const markup = renderToStaticMarkup(
    createElement(ChordBankDialog, { initialLabel: "C/E", onClose: () => {} }),
  );
  expect(markup).toContain("Sin diagrama para esta búsqueda");
  expect(markup).not.toContain("<h3>Do mayor</h3>");
  expect(markup).not.toContain('class="chord-diagram"');
});

it("muestra los acordes de la canción una vez, marca el actual y conserva los desconocidos", () => {
  const chords = ["Bb", "A#", "N", "C/E"].map((label, i) => ({
    label,
    start_ms: i * 1000,
    end_ms: (i + 1) * 1000,
    root: null,
    quality: null,
    score: 1,
    evidence_kind: "manual",
    engine_version: "test",
  }));
  const markup = renderToStaticMarkup(
    createElement(SongChordDiagrams, {
      chords,
      activeLabel: "A#",
      onOpen: () => {},
    }),
  );
  expect(markup.match(/Cómo tocar/g)).toHaveLength(2);
  expect(markup).toContain("song-diagram-button active");
  expect(markup).toContain("Sin diagrama");
  expect(markup).not.toContain("Cómo tocar N");
});

it("no ocupa espacio cuando la canción no tiene acordes", () => {
  expect(
    renderToStaticMarkup(
      createElement(SongChordDiagrams, { chords: [], onOpen: () => {} }),
    ),
  ).toBe("");
});
