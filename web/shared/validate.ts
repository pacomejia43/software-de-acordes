import type { ChordSegment, LyricSegment } from "../../src/lib/types";
import {
  ID_PATTERN,
  LIMITS,
  NOTE_KINDS,
  ROLES,
  type Note,
  type NoteKind,
  type Role,
  type Setlist,
  type SharedPractice,
  type SharedSong,
} from "./model.js";

export class ValidationError extends Error {}

type Obj = Record<string, unknown>;

function obj(value: unknown, what: string): Obj {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new ValidationError(`${what} debe ser un objeto.`);
  return value as Obj;
}
function str(value: unknown, what: string, max: number, allowEmpty = false) {
  if (typeof value !== "string" || (!allowEmpty && !value.trim()))
    throw new ValidationError(`${what} es obligatorio.`);
  if (Array.from(value).length > max)
    throw new ValidationError(`${what} es demasiado largo.`);
  return value;
}
function ms(value: unknown, what: string) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > 24 * 3600 * 1000
  )
    throw new ValidationError(`${what} no es un tiempo válido.`);
  return value;
}
function int(value: unknown, what: string, min: number, max: number) {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  )
    throw new ValidationError(`${what} está fuera de rango.`);
  return value;
}
function list(value: unknown, what: string, max: number): unknown[] {
  if (!Array.isArray(value))
    throw new ValidationError(`${what} debe ser una lista.`);
  if (value.length > max) throw new ValidationError(`${what} es demasiado larga.`);
  return value;
}
export function validId(value: unknown, what = "El identificador"): string {
  if (typeof value !== "string" || !ID_PATTERN.test(value))
    throw new ValidationError(`${what} no es válido.`);
  return value;
}

function lyric(raw: unknown): LyricSegment {
  const o = obj(raw, "Cada línea de letra");
  const words = o.words === undefined ? [] : list(o.words, "Las palabras", 500);
  return {
    start_ms: ms(o.start_ms, "El inicio de la letra"),
    end_ms: ms(o.end_ms, "El final de la letra"),
    text: str(o.text, "La letra", LIMITS.text, true),
    words: words.map((w) => {
      const x = obj(w, "Cada palabra");
      return {
        text: str(x.text, "La palabra", 200, true),
        start_ms: ms(x.start_ms, "El inicio de la palabra"),
        end_ms: ms(x.end_ms, "El final de la palabra"),
        start_char: int(x.start_char, "start_char", 0, 100000),
        end_char: int(x.end_char, "end_char", 0, 100000),
      };
    }),
  };
}

function chord(raw: unknown): ChordSegment {
  const o = obj(raw, "Cada acorde");
  let anchor: ChordSegment["lyric_anchor"] = null;
  if (o.lyric_anchor) {
    const a = obj(o.lyric_anchor, "El anclaje");
    anchor = {
      lyric_index: int(a.lyric_index, "lyric_index", 0, LIMITS.lyrics),
      char_index: int(a.char_index, "char_index", 0, 100000),
    };
  }
  return {
    start_ms: ms(o.start_ms, "El inicio del acorde"),
    end_ms: ms(o.end_ms, "El final del acorde"),
    root: typeof o.root === "number" ? int(o.root, "root", 0, 11) : null,
    quality: typeof o.quality === "string" ? o.quality.slice(0, 32) : null,
    label: str(o.label, "El acorde", LIMITS.label),
    score: typeof o.score === "number" ? o.score : 0,
    evidence_kind: str(o.evidence_kind ?? "", "evidence_kind", 32, true),
    engine_version: "",
    lyric_anchor: anchor,
  };
}

function practice(raw: unknown): SharedPractice {
  const o = obj(raw ?? {}, "La práctica");
  const bpm = o.bpm;
  return {
    transpose: int(o.transpose ?? 0, "transpose", -24, 24),
    capo: int(o.capo ?? 0, "capo", 0, 12),
    prefer_flats: o.prefer_flats === true,
    bpm:
      typeof bpm === "number" && Number.isFinite(bpm) && bpm >= 20 && bpm <= 400
        ? bpm
        : null,
    beats_per_bar: int(o.beats_per_bar ?? 4, "beats_per_bar", 1, 32),
    beat_offset_ms: ms(o.beat_offset_ms ?? 0, "beat_offset_ms"),
  };
}

export function parseSong(raw: unknown, id: string, now: number): SharedSong {
  const o = obj(raw, "La canción");
  return {
    id: validId(id),
    title: str(o.title, "El título", LIMITS.title),
    duration_ms: ms(o.duration_ms, "La duración"),
    revision: int(o.revision ?? 0, "revision", 0, Number.MAX_SAFE_INTEGER),
    published_at: now,
    lyrics: list(o.lyrics, "La letra", LIMITS.lyrics).map(lyric),
    chords: list(o.chords, "Los acordes", LIMITS.chords).map(chord),
    practice: practice(o.practice),
  };
}

export function parseNoteInput(
  raw: unknown,
  songId: string,
  id: string,
  now: number,
  created = now,
): Note {
  const o = obj(raw, "La nota");
  if (!ROLES.includes(o.role as Role))
    throw new ValidationError("El rol no es válido.");
  if (!NOTE_KINDS.includes(o.kind as NoteKind))
    throw new ValidationError("El tipo de nota no es válido.");
  return {
    id: validId(id),
    song_id: validId(songId),
    role: o.role as Role,
    kind: o.kind as NoteKind,
    text: str(o.text, "El texto de la nota", LIMITS.noteText),
    at_ms: ms(o.at_ms ?? 0, "La posición"),
    shared: o.shared !== false,
    created_at: created,
    updated_at: now,
  };
}

export function parseSetlist(raw: unknown, id: string, now: number): Setlist {
  const o = obj(raw, "El setlist");
  const ids = list(o.song_ids, "Las canciones", LIMITS.setlistSongs).map((s) =>
    validId(s, "El identificador de canción"),
  );
  return {
    id: validId(id),
    name: str(o.name, "El nombre", LIMITS.setlistName),
    song_ids: [...new Set(ids)],
    updated_at: now,
  };
}
