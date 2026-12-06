import { describe, expect, it } from "vitest";
import {
  cueGroup,
  deleteChord,
  editableChords,
  insertChord,
  rebindChord,
  replaceChord,
  retimeChord,
} from "./chordEdit";
import { validateEdits } from "./timeline";
import type { ChordSegment } from "./types";

const seg = (
  start_ms: number,
  end_ms: number,
  label: string,
  extra: Partial<ChordSegment> = {},
): ChordSegment => ({
  start_ms,
  end_ms,
  root: null,
  quality: null,
  label,
  score: 0.9,
  evidence_kind: "audio",
  engine_version: "x",
  ...extra,
});
const base = () => [
  seg(0, 2000, "C"),
  seg(2000, 4000, "G"),
  seg(4000, 6000, "Am"),
  seg(6000, 8000, "F"),
];
const valid = (c: ChordSegment[]) =>
  expect(validateEdits(10000, [], c)).toBeNull();

describe("edición directa de acordes", () => {
  it("renombra un acorde y lo marca como manual", () => {
    const next = replaceChord(base(), 1, "Em");
    expect(next[1]).toMatchObject({
      label: "Em",
      evidence_kind: "manual",
      score: 1,
    });
    expect(next[1].root).toBe(4);
    expect(next[0].label).toBe("C");
    valid(next);
  });
  it("rechaza nombres vacíos o enormes sin cambiar nada", () => {
    const chords = base();
    expect(replaceChord(chords, 1, "  ")).toBe(chords);
    expect(replaceChord(chords, 1, "x".repeat(65))).toBe(chords);
  });
  it("al quitar un acorde, el anterior sigue sonando", () => {
    const next = deleteChord(base(), 2);
    expect(next.map((c) => c.label)).toEqual(["C", "G", "F"]);
    expect(next[1]).toMatchObject({ start_ms: 2000, end_ms: 6000 });
    valid(next);
  });
  it("quitar el primero deja el hueco, sin inventar nada", () => {
    const next = deleteChord(base(), 0);
    expect(next[0]).toMatchObject({ label: "G", start_ms: 2000 });
    valid(next);
  });
  it("renombrar o quitar afecta a todo el grupo del mismo acorde", () => {
    const chords = [
      seg(0, 1000, "C"),
      seg(1000, 2000, "N", { evidence_kind: "ambiguous" }),
      seg(2000, 3000, "C"),
      seg(3000, 4000, "G"),
    ];
    const view = editableChords(chords);
    expect(cueGroup(view, 0).length).toBeGreaterThan(1);
    expect(
      replaceChord(view, 0, "Dm").filter((c) => c.label === "Dm"),
    ).toHaveLength(cueGroup(view, 0).length);
    expect(deleteChord(view, 0).some((c) => c.label === "C")).toBe(false);
  });
  it("inserta partiendo el acorde que suena", () => {
    const next = insertChord(
      base(),
      3000,
      "D",
      { lyric_index: 0, char_index: 4 },
      10000,
    )!;
    expect(next.map((c) => [c.label, c.start_ms, c.end_ms])).toEqual([
      ["C", 0, 2000],
      ["G", 2000, 3000],
      ["D", 3000, 4000],
      ["Am", 4000, 6000],
      ["F", 6000, 8000],
    ]);
    expect(next[2].lyric_anchor).toEqual({ lyric_index: 0, char_index: 4 });
    valid(next);
  });
  it("si cae justo al inicio de otro acorde, comparten el tiempo", () => {
    const next = insertChord(base(), 2000, "D", null, 10000)!;
    expect(next.map((c) => c.label)).toEqual(["C", "G", "D", "Am", "F"]);
    expect(next[1].end_ms).toBe(next[2].start_ms);
    valid(next);
  });
  it("inserta en un hueco sin pasar del siguiente acorde ni de la duración", () => {
    const gap = [seg(0, 1000, "C"), seg(2500, 4000, "G")];
    const next = insertChord(gap, 1200, "D", null, 10000)!;
    expect(next.map((c) => [c.label, c.end_ms])).toEqual([
      ["C", 1000],
      ["D", 2500],
      ["G", 4000],
    ]);
    valid(next);
    expect(insertChord(base(), 10000, "D", null, 10000)).toBeNull();
    expect(insertChord(base(), 9900, "D", null, 10000)).toBeNull();
    expect(insertChord(base(), 5000, " ", null, 10000)).toBeNull();
  });
  it("rebindChord cambia la sílaba sin tocar el tiempo", () => {
    const next = rebindChord(base(), 3, { lyric_index: 0, char_index: 2 });
    expect(next.map((c) => [c.label, c.start_ms, c.end_ms])).toEqual(
      base().map((c) => [c.label, c.start_ms, c.end_ms]),
    );
    expect(next[3].lyric_anchor).toEqual({ lyric_index: 0, char_index: 2 });
    valid(next);
  });
  it("retimeChord mueve el segundo y conserva nombre y sílaba", () => {
    const chords = rebindChord(base(), 3, { lyric_index: 0, char_index: 2 });
    const next = retimeChord(chords, 3, 1000, 10000)!;
    const moved = next.find((c) => c.label === "F")!;
    expect(moved.start_ms).toBe(1000);
    expect(moved.lyric_anchor).toEqual({ lyric_index: 0, char_index: 2 });
    valid(next);
  });
  it("retimeChord coloca el acorde exactamente donde se pide y solo mueve ese", () => {
    const chords = [
      ...base(),
      seg(8000, 9000, "N", { evidence_kind: "ambiguous" }),
      seg(9000, 10000, "F"),
    ];
    const view = editableChords(chords);
    const index = view.findIndex((c) => c.label === "G");
    const next = retimeChord(view, index, 3333, 10000)!;
    const moved = next.find((c) => c.label === "G")!;
    expect(moved.start_ms).toBe(3333);
    expect(next.map((c) => c.label)).toEqual(view.map((c) => c.label));
    valid(next);
  });
  it("retimeChord no desplaza otras repeticiones del mismo acorde", () => {
    const chords = [
      seg(0, 2000, "C"),
      seg(2000, 4000, "G"),
      seg(4000, 6000, "C"),
    ];
    const next = retimeChord(chords, 0, 500, 10000);
    expect(next).not.toBeNull();
    expect(next!.filter((c) => c.label === "C")).toHaveLength(2);
  });
  it("retimeChord rechaza el segundo de otro acorde en vez de moverlo a otro lado", () => {
    expect(retimeChord(base(), 3, 2000, 10000)).toBeNull();
  });
  it("no modifica la lista original", () => {
    const chords = base();
    const copy = JSON.stringify(chords);
    replaceChord(chords, 0, "Dm");
    deleteChord(chords, 1);
    rebindChord(chords, 3, { lyric_index: 0, char_index: 0 });
    retimeChord(chords, 3, 1000, 10000);
    expect(JSON.stringify(chords)).toBe(copy);
  });
});
