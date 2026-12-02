import { invoke, convertFileSrc, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  Bootstrap,
  SongDocument,
  Settings,
  Progress,
  Edits,
} from "./types";
export const api = {
  bootstrap: () => invoke<Bootstrap>("get_bootstrap"),
  importFile: (path: string) => invoke<SongDocument>("import_file", { path }),
  importYoutube: (url: string) =>
    invoke<SongDocument>("import_youtube", { url }),
  song: (id: string) => invoke<SongDocument>("get_song", { id }),
  deleteSong: (id: string, expectedRevision: number) =>
    invoke<string | null>("delete_song", { id, expectedRevision }),
  analyze: (id: string, withLyrics: boolean) =>
    invoke<Progress>("start_analysis", { id, withLyrics }),
  cancel: (jobId: string) => invoke<void>("cancel_analysis", { jobId }),
  save: (id: string, expectedRevision: number, edits: Edits) =>
    invoke<SongDocument>("save_edits", { id, expectedRevision, edits }),
  settings: (settings: Settings) =>
    invoke<Settings>("save_settings", { settings }),
  model: (path: string) => invoke<Settings>("import_model", { path }),
  audio: async (id: string) => {
    const path = await invoke<string | null>("get_audio_path", { id });
    return path ? convertFileSrc(path) : null;
  },
  export: (id: string, format: string, destination: string) =>
    invoke<void>("export_song", { id, format, destination }),
  revisions: (id: string) => invoke<number[]>("get_revisions", { id }),
  revision: (id: string, revision: number) =>
    invoke<SongDocument>("get_revision", { id, revision }),
  progress: (callback: (p: Progress) => void) =>
    listen<Progress>("analysis-progress", (e) => callback(e.payload)),
};
export { isTauri };
