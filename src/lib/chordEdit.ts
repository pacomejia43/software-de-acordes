import type { ChordSegment, LyricAnchor } from "./types";
import { chordRepresentatives, readableChords } from "./chordDisplay";
import { findGuitarChord } from "./guitarChords";

const MIN_NEW_MS = 300;
const DEFAULT_NEW_MS = 2000;

/**
 * Direct editing works on the reading view of the chords: contiguous repeats
 * are merged, and one "cue" (the first segment of a run of the same chord) is
 * what the user sees, drags, renames or removes. Every operation returns a
 * new, ordered, non-overlapping list and never mutates its input.
 */
export function editableChords(chords: ChordSegment[]): ChordSegment[] {
  return readableChords(chords);
}

/** Indices of every segment shown through the same cue as `chords[index]`. */
export function cueGroup(chords: ChordSegment[], index: number): number[] {
  const cues = chordRepresentatives(chords);
  const cue = cues.get(chords[index]);
  return chords.flatMap((c, i) => (cues.get(c) === cue ? [i] : []));
}

function manual(c: ChordSegment, label: string): ChordSegment {
  const known = findGuitarChord(label);
  return {
    ...c,
    label,
    root: known?.root ?? null,
    quality: known?.quality ?? null,
    score: 1,
    evidence_kind: "manual",
    engine_version: "manual",
  };
}

export function replaceChord(
  chords: ChordSegment[],
  index: number,
  label: string,
): ChordSegment[] {
  const symbol = label.trim();
  if (!symbol || symbol.length > 64 || !chords[index]) return chords;
  const group = new Set(cueGroup(chords, index));
  return chords.map((c, i) => (group.has(i) ? manual(c, symbol) : c));
}

/** Removes a chord; the previous chord keeps sounding through the gap. */
export function deleteChord(
  chords: ChordSegment[],
  index: number,
): ChordSegment[] {
  if (!chords[index]) return chords;
  const group = new Set(cueGroup(chords, index));
  const result: ChordSegment[] = [];
  chords.forEach((c, i) => {
    if (!group.has(i)) {
      result.push(c);
      return;
    }
    const previous = result.at(-1);
    if (previous && previous.end_ms === c.start_ms)
      result[result.length - 1] = { ...previous, end_ms: c.end_ms };
  });
  return result;
}

/**
 * Starts `label` at `atMs`, splitting whichever chord is sounding there.
 * `anchor` pins it above a word. Returns null when there is no room.
 */
export function insertChord(
  chords: ChordSegment[],
  atMs: number,
  label: string,
  anchor: LyricAnchor | null,
  durationMs: number,
): ChordSegment[] | null {
  const symbol = label.trim();
  const at = Math.round(atMs);
  if (!symbol || symbol.length > 64 || !(at >= 0) || at >= durationMs)
    return null;
  const template: ChordSegment = {
    start_ms: at,
    end_ms: at + 1,
    root: null,
    quality: null,
    label: symbol,
    score: 1,
    evidence_kind: "manual",
    engine_version: "manual",
    lyric_anchor: anchor,
  };
  const make = (start: number, end: number): ChordSegment => ({
    ...manual(template, symbol),
    start_ms: start,
    end_ms: end,
    lyric_anchor: anchor,
  });
  const host = chords.findIndex((c) => c.start_ms <= at && at < c.end_ms);
  if (host >= 0) {
    const c = chords[host];
    // Landing exactly on the start of a chord: share its time instead of erasing it.
    const start =
      at === c.start_ms && c.end_ms - c.start_ms >= 2
        ? c.start_ms + Math.floor((c.end_ms - c.start_ms) / 2)
        : at;
    if (start >= c.end_ms) return null;
    const head = start > c.start_ms ? [{ ...c, end_ms: start }] : [];
    return [
      ...chords.slice(0, host),
      ...head,
      make(start, c.end_ms),
      ...chords.slice(host + 1),
    ];
  }
  const next = chords.find((c) => c.start_ms > at);
  const end = Math.min(
    next?.start_ms ?? durationMs,
    at + DEFAULT_NEW_MS,
    durationMs,
  );
  if (end - at < MIN_NEW_MS) return null;
  const position = chords.findIndex((c) => c.start_ms > at);
  const before = position < 0 ? chords : chords.slice(0, position);
  const after = position < 0 ? [] : chords.slice(position);
  return [...before, make(at, end), ...after];
}

/**
 * Arrastrar un acorde a otra sílaba: conserva su tiempo y fija esa sílaba a él.
 * El acorde no se mueve en el tiempo (ni antes ni después).
 */
export function rebindChord(
  chords: ChordSegment[],
  index: number,
  anchor: LyricAnchor,
): ChordSegment[] {
  if (!chords[index]) return chords;
  const cue = chordRepresentatives(chords).get(chords[index]);
  return chords.map((c) => (c === cue ? { ...c, lyric_anchor: anchor } : c));
}

/**
 * Cambia el instante exacto en que empieza un acorde. Solo se mueve ese acorde:
 * el anterior se alarga para cubrir el hueco y el que suena en el nuevo instante
 * se parte. Si el instante coincide con el inicio de otro acorde no hay lugar
 * (devuelve null) en vez de colocarlo en otro sitio.
 */
export function retimeChord(
  chords: ChordSegment[],
  index: number,
  atMs: number,
  durationMs: number,
): ChordSegment[] | null {
  const chord = chords[index];
  if (!chord) return null;
  const cue = chordRepresentatives(chords).get(chord) ?? chord;
  const at = Math.round(atMs);
  if (at === cue.start_ms) return chords;
  if (!(at >= 0) || at >= durationMs) return null;
  const i = chords.indexOf(cue);
  const rest = chords.filter((_, k) => k !== i);
  const previous = chords[i - 1];
  if (previous && previous.end_ms === cue.start_ms)
    rest[i - 1] = { ...previous, end_ms: cue.end_ms };
  const host = rest.findIndex((c) => c.start_ms <= at && at < c.end_ms);
  if (host >= 0) {
    const c = rest[host];
    if (c.start_ms === at) return null;
    return [
      ...rest.slice(0, host),
      { ...c, end_ms: at },
      { ...cue, start_ms: at, end_ms: c.end_ms },
      ...rest.slice(host + 1),
    ];
  }
  const next = rest.find((c) => c.start_ms > at);
  const end = Math.min(
    next?.start_ms ?? durationMs,
    at + Math.max(cue.end_ms - cue.start_ms, DEFAULT_NEW_MS),
    durationMs,
  );
  if (end - at < MIN_NEW_MS) return null;
  const position = rest.findIndex((c) => c.start_ms > at);
  const before = position < 0 ? rest : rest.slice(0, position);
  const after = position < 0 ? [] : rest.slice(position);
  return [...before, { ...cue, start_ms: at, end_ms: end }, ...after];
}
