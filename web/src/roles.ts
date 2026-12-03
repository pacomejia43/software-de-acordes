import type { Note, NoteKind, Role, SharedPractice } from "../shared/model";

export interface RoleConfig {
  label: string;
  emoji: string;
  /** How chords appear by default; the user can still toggle them. */
  chords: "full" | "bass" | "none";
  bars: boolean;
  /** Shared notes of these kinds are shown to the role. */
  kinds: NoteKind[];
}

export const ROLE_CONFIG: Record<Role, RoleConfig> = {
  guitarra: {
    label: "Guitarra",
    emoji: "🎸",
    chords: "full",
    bars: false,
    kinds: ["corte", "remate", "nota"],
  },
  bajo: {
    label: "Bajo",
    emoji: "🎚️",
    chords: "bass",
    bars: false,
    kinds: ["corte", "remate", "nota"],
  },
  bateria: {
    label: "Batería",
    emoji: "🥁",
    chords: "none",
    bars: true,
    kinds: ["corte", "remate", "nota"],
  },
  voz: {
    label: "Voz",
    emoji: "🎤",
    chords: "none",
    bars: false,
    kinds: ["corte", "remate", "nota"],
  },
  teclas: {
    label: "Teclados / sintes",
    emoji: "🎹",
    chords: "full",
    bars: false,
    kinds: ["corte", "remate", "efecto", "banco", "nota"],
  },
};

export const KIND_LABEL: Record<NoteKind, string> = {
  corte: "Corte",
  remate: "Remate",
  efecto: "Efecto #",
  banco: "Banco de sonido",
  nota: "Nota",
};

/** A note is yours, or shared with everyone and relevant to your role. */
export function noteVisible(note: Note, role: Role): boolean {
  return (
    note.role === role ||
    (note.shared && ROLE_CONFIG[role].kinds.includes(note.kind))
  );
}

const NOTE_AT_START = /^(?:sol|do|re|mi|fa|la|si|[A-Ga-g])(?:[#b♯♭])?/i;

/** The note the bass plays: the slash bass when present, else the root. */
export function bassLabel(label: string): string {
  if (label === "N") return label;
  const slash = label.indexOf("/");
  const source = slash >= 0 ? label.slice(slash + 1) : label;
  return NOTE_AT_START.exec(source)?.[0] ?? label;
}

/** 1-based bar number at a time, or null when the song has no tempo. */
export function barAt(ms: number, p: SharedPractice): number | null {
  if (!p.bpm) return null;
  const bar = (60000 / p.bpm) * p.beats_per_bar;
  return Math.max(0, Math.floor((ms - p.beat_offset_ms) / bar)) + 1;
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && value in ROLE_CONFIG;
}
