import { invoke, convertFileSrc, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { demoInvoke } from "./demo";
import type {
  Bootstrap,
  SongDocument,
  Settings,
  Progress,
  Edits,
  PracticeSettings,
  TempoEstimate,
  StemName,
  StemTrack,
} from "./types";
const demo = !isTauri();
const call = <T>(cmd: string, args?: Record<string, unknown>) =>
  demo ? demoInvoke<T>(cmd, args) : invoke<T>(cmd, args);
const fileSrc = (path: string) => (demo ? path : convertFileSrc(path));
export const api = {
  bootstrap: () => call<Bootstrap>("get_bootstrap"),
  importFile: (path: string) => call<SongDocument>("import_file", { path }),
  importYoutube: (url: string) => call<SongDocument>("import_youtube", { url }),
  song: (id: string) => call<SongDocument>("get_song", { id }),
  deleteSong: (id: string, expectedRevision: number) =>
    call<string | null>("delete_song", { id, expectedRevision }),
  analyze: (id: string, withLyrics: boolean) =>
    call<Progress>("start_analysis", { id, withLyrics }),
  cancel: (jobId: string) => call<void>("cancel_analysis", { jobId }),
  save: (id: string, expectedRevision: number, edits: Edits) =>
    call<SongDocument>("save_edits", { id, expectedRevision, edits }),
  rename: (id: string, title: string) =>
    call<SongDocument>("rename_song", { id, title }),
  setColor: (id: string, color: string | null) =>
    call<SongDocument>("set_song_color", { id, color }),
  setLock: (id: string, locked: boolean) =>
    call<SongDocument>("set_song_lock", { id, locked }),
  rebaseKey: (id: string, expectedRevision: number) =>
    call<SongDocument>("rebase_key", { id, expectedRevision }),
  practice: (
    id: string,
    expectedRevision: number,
    settings: PracticeSettings,
  ) => call<SongDocument>("save_practice", { id, expectedRevision, settings }),
  estimateTempo: (id: string) => call<TempoEstimate>("estimate_tempo", { id }),
  prepareStems: (id: string) => call<Progress>("prepare_stems", { id }),
  stemTracks: async (id: string, semitones = 0): Promise<StemTrack[]> =>
    (
      await call<{ name: StemName; path: string }[]>(
        semitones ? "get_transposed_stems" : "get_stem_tracks",
        semitones ? { id, semitones } : { id },
      )
    ).map((track) => ({ name: track.name, src: fileSrc(track.path) })),
  settings: (settings: Settings) =>
    call<Settings>("save_settings", { settings }),
  model: (path: string) => call<Settings>("import_model", { path }),
  audio: async (id: string, semitones = 0) => {
    const path = semitones
      ? await call<string>("get_transposed_audio", { id, semitones })
      : await call<string | null>("get_audio_path", { id });
    return path ? fileSrc(path) : null;
  },
  export: (id: string, format: string, destination: string) =>
    call<void>("export_song", { id, format, destination }),
  publish: (id: string) => call<string>("publish_song", { id }),
  revisions: (id: string) => call<number[]>("get_revisions", { id }),
  revision: (id: string, revision: number) =>
    call<SongDocument>("get_revision", { id, revision }),
  progress: (callback: (p: Progress) => void) =>
    listen<Progress>("analysis-progress", (e) => callback(e.payload)),
  closeRequested: (callback: () => void) => listen("close-requested", callback),
  registerCloseGuard: () => call<void>("register_close_guard"),
  answerCloseRequest: (allow: boolean) =>
    call<void>("answer_close_request", { allow }),
};
export { isTauri, demo as isDemo };
