// Modo demostración: sin Tauri (navegador) la app usa esta canción de ejemplo
// en memoria para poder revisar la interfaz sin instalar el escritorio.
import { defaultPractice } from "./practice";
import { transposeLabel } from "./transpose";
import type {
  Bootstrap,
  ChordSegment,
  Edits,
  LyricSegment,
  PracticeSettings,
  Settings,
  SongDocument,
} from "./types";

const ROWS = [
  "INTRO",
  "Qué casualidad que la vida me llevó",
  "justo hasta tu voz",
  "y ahora todo tiene color",
  "Qué casualidad que te quedaste aquí",
  "",
  "CORO",
  "Perfume de mujer en mi piel",
  "me enseñó a bailar bajo la lluvia",
  "y ya no quiero más que estar contigo",
  "no hay nada más que pedir",
];
const CHORDS = [
  "D",
  "Dm",
  "C#m",
  "F#",
  "Bm",
  "E",
  "A",
  "F#m",
  "C#",
  "Bm",
  "A",
  "Dm",
  "E",
  "A",
];

function lyrics(): LyricSegment[] {
  let t = 0;
  const out: LyricSegment[] = [];
  for (const text of ROWS) {
    if (!text || text === "INTRO" || text === "CORO") {
      out.push({ start_ms: t, end_ms: t + 1, text, words: [] });
      t += 1;
      continue;
    }
    const start = t;
    const found = [...text.matchAll(/\S+/gu)];
    const words = found.map((m, i) => ({
      text: m[0],
      start_ms: start + i * 450,
      end_ms: start + i * 450 + 420,
      start_char: m.index!,
      end_char: m.index! + m[0].length,
    }));
    t = start + found.length * 450 + 300;
    out.push({ start_ms: start, end_ms: t, text, words });
  }
  return out;
}

function chords(): ChordSegment[] {
  return CHORDS.map((label, i) => ({
    start_ms: i * 2500,
    end_ms: (i + 1) * 2500,
    root: null,
    quality: null,
    label,
    score: 0.9,
    evidence_kind: "audio",
    engine_version: "demo",
  }));
}

const DURATION = CHORDS.length * 2500;

/** WAV mono en silencio, para que el reproductor avance sin audio real. */
function silentWav(ms: number): string {
  const rate = 8000;
  const samples = Math.ceil((ms / 1000) * rate);
  const buffer = new ArrayBuffer(44 + samples);
  const v = new DataView(buffer);
  const tag = (o: number, s: string) =>
    [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  tag(0, "RIFF");
  v.setUint32(4, 36 + samples, true);
  tag(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  tag(36, "data");
  v.setUint32(40, samples, true);
  new Uint8Array(buffer, 44).fill(128);
  return URL.createObjectURL(new Blob([buffer], { type: "audio/wav" }));
}

const settings: Settings = {
  offline: false,
  language: "es",
  model_path: "",
  ffmpeg_path: "",
  ffprobe_path: "",
  whisper_path: "",
  ytdlp_path: "",
  deno_path: "",
  separate_sources: false,
  separator_path: "",
  threads: 1,
  publish_url: "",
  publish_key: "",
};

let song: SongDocument = {
  schema_version: 1,
  id: "demo-perfume",
  title: "Perfume (demo)",
  source: "demo",
  created_at: 0,
  revision: 1,
  duration_ms: DURATION,
  status: "ready",
  audio_path: "demo",
  lyrics: lyrics(),
  chords: chords(),
  edits: { lyrics: null, chords: null },
  warnings: [],
  analysis: {
    waveform: Array.from(
      { length: 160 },
      (_, i) =>
        Math.round(
          (0.25 +
            0.6 * Math.abs(Math.sin(i / 7)) * (0.6 + 0.4 * Math.sin(i / 23))) *
            100,
        ) / 100,
    ),
  },
  practice: { ...defaultPractice(), bpm: 96, beats_per_bar: 4 },
  practice_revision: 0,
};
let audioUrl: string | null = null;

const bootstrap = (): Bootstrap => ({
  songs: [song],
  settings,
  diagnostics: {
    tools: [],
    model: { name: "model", path: "", available: false, detail: "demo" },
    separation: { name: "sep", path: "", available: false, detail: "demo" },
    data_dir: "demo",
    recovery_notice: null,
  },
  current_job: null,
});

export async function demoInvoke<T>(
  cmd: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const ok = (value: unknown) => value as T;
  switch (cmd) {
    case "get_bootstrap":
      return ok(bootstrap());
    case "get_song":
      return ok(song);
    case "save_edits": {
      const edits = args.edits as Edits;
      song = {
        ...song,
        revision: song.revision + 1,
        edits,
        lyrics: edits.lyrics ?? song.lyrics,
      };
      return ok(song);
    }
    case "rename_song": {
      song = { ...song, title: String(args.title).trim() || song.title };
      return ok(song);
    }
    case "set_song_color": {
      if (song.locked) throw new Error("La pista está bloqueada.");
      song = {
        ...song,
        color: null,
        tint: (args.color as string | null) ?? null,
      };
      return ok(song);
    }
    case "set_song_lock": {
      song = { ...song, locked: Boolean(args.locked) };
      return ok(song);
    }
    case "rebase_key": {
      const current = song.practice ?? defaultPractice();
      const shift = current.transpose;
      if (song.locked || !shift) throw new Error("No hay un tono que fijar.");
      const move = (c: ChordSegment): ChordSegment => ({
        ...c,
        label: transposeLabel(c.label, shift, current.prefer_flats),
        root: c.root === null ? null : (c.root + shift + 120) % 12,
      });
      song = {
        ...song,
        revision: song.revision + 1,
        chords: song.chords.map(move),
        edits: {
          ...song.edits,
          chords: song.edits.chords ? song.edits.chords.map(move) : null,
        },
        key_shift: (song.key_shift ?? 0) + shift,
        practice: { ...current, transpose: 0 },
        practice_revision: (song.practice_revision ?? 0) + 1,
      };
      return ok(song);
    }
    case "save_practice": {
      song = {
        ...song,
        practice: args.settings as PracticeSettings,
        practice_revision: (song.practice_revision ?? 0) + 1,
      };
      return ok(song);
    }
    case "get_transposed_audio":
    case "get_audio_path":
      return ok((audioUrl ??= silentWav(DURATION)));
    case "save_settings":
      return ok(args.settings);
    case "estimate_tempo":
      return ok({ bpm: 96, confidence: 0.9, beat_offset_ms: 0 });
    case "get_revisions":
      return ok([]);
    case "get_stem_tracks":
      return ok([]);
    case "register_close_guard":
      return ok(undefined);
    default:
      throw new Error(
        "Función disponible solo en la aplicación de escritorio.",
      );
  }
}
