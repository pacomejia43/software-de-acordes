import type { Note, Setlist, SharedSong, SongSummary } from "../shared/model.js";

export interface Store {
  listSongs(): Promise<SongSummary[]>;
  getSong(id: string): Promise<SharedSong | null>;
  putSong(song: SharedSong): Promise<void>;
  deleteSong(id: string): Promise<void>;
  listNotes(songId: string): Promise<Note[]>;
  getNote(songId: string, id: string): Promise<Note | null>;
  putNote(note: Note): Promise<void>;
  deleteNote(songId: string, id: string): Promise<boolean>;
  listSetlists(): Promise<Setlist[]>;
  putSetlist(list: Setlist): Promise<void>;
  deleteSetlist(id: string): Promise<boolean>;
  /** Counts an attempt in a rolling window and returns the new count. */
  countAttempt(key: string, now: number, windowMs: number): Promise<number>;
}

export function summary(song: SharedSong): SongSummary {
  return {
    id: song.id,
    title: song.title,
    duration_ms: song.duration_ms,
    revision: song.revision,
    published_at: song.published_at,
  };
}

export class MemoryStore implements Store {
  songs = new Map<string, SharedSong>();
  notes = new Map<string, Note>();
  setlists = new Map<string, Setlist>();
  async listSongs() {
    return [...this.songs.values()]
      .map(summary)
      .sort((a, b) => a.title.localeCompare(b.title, "es"));
  }
  async getSong(id: string) {
    return this.songs.get(id) ?? null;
  }
  async putSong(song: SharedSong) {
    this.songs.set(song.id, song);
  }
  async deleteSong(id: string) {
    this.songs.delete(id);
    for (const [key, note] of this.notes)
      if (note.song_id === id) this.notes.delete(key);
  }
  async listNotes(songId: string) {
    return [...this.notes.values()]
      .filter((n) => n.song_id === songId)
      .sort((a, b) => a.at_ms - b.at_ms || a.created_at - b.created_at);
  }
  async getNote(songId: string, id: string) {
    const note = this.notes.get(id);
    return note && note.song_id === songId ? note : null;
  }
  async putNote(note: Note) {
    this.notes.set(note.id, note);
  }
  async deleteNote(songId: string, id: string) {
    const note = this.notes.get(id);
    if (!note || note.song_id !== songId) return false;
    return this.notes.delete(id);
  }
  async listSetlists() {
    return [...this.setlists.values()].sort((a, b) =>
      a.name.localeCompare(b.name, "es"),
    );
  }
  async putSetlist(list: Setlist) {
    this.setlists.set(list.id, list);
  }
  async deleteSetlist(id: string) {
    return this.setlists.delete(id);
  }
  attempts = new Map<string, { count: number; start: number }>();
  async countAttempt(key: string, now: number, windowMs: number) {
    const row = this.attempts.get(key);
    const next =
      row && now - row.start < windowMs
        ? { count: row.count + 1, start: row.start }
        : { count: 1, start: now };
    this.attempts.set(key, next);
    return next.count;
  }
}
