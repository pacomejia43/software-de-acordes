import type { ChordSegment, LyricSegment } from "../../src/lib/types";

export const ROLES = ["guitarra", "bajo", "bateria", "voz", "teclas"] as const;
export type Role = (typeof ROLES)[number];

export const NOTE_KINDS = [
  "corte",
  "remate",
  "efecto",
  "banco",
  "nota",
] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

export interface SharedPractice {
  transpose: number;
  capo: number;
  prefer_flats: boolean;
  bpm: number | null;
  beats_per_bar: number;
  beat_offset_ms: number;
}

/** What the desktop app publishes: the reading data, never the audio. */
export interface SharedSong {
  id: string;
  title: string;
  duration_ms: number;
  revision: number;
  published_at: number;
  lyrics: LyricSegment[];
  chords: ChordSegment[];
  practice: SharedPractice;
}

export interface SongSummary {
  id: string;
  title: string;
  duration_ms: number;
  revision: number;
  published_at: number;
}

export interface Note {
  id: string;
  song_id: string;
  role: Role;
  kind: NoteKind;
  text: string;
  at_ms: number;
  shared: boolean;
  created_at: number;
  updated_at: number;
}

export interface Setlist {
  id: string;
  name: string;
  song_ids: string[];
  updated_at: number;
}

export const LIMITS = {
  bodyBytes: 1_500_000,
  title: 200,
  lyrics: 3000,
  chords: 20000,
  text: 4000,
  label: 32,
  noteText: 500,
  notesPerSong: 500,
  setlists: 100,
  setlistSongs: 200,
  setlistName: 80,
  songs: 500,
} as const;

export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
