import { neon } from "@neondatabase/serverless";
import type { Note, Setlist, SharedSong, SongSummary } from "../shared/model.js";
import type { Store } from "./store.js";

/** Postgres (Neon, free tier). Songs are small JSON documents; no audio. */
export class NeonStore implements Store {
  private sql: (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => Promise<Record<string, unknown>[]>;
  private ready: Promise<void> | null = null;
  constructor(url: string) {
    this.sql = neon(url) as unknown as NeonStore["sql"];
  }
  private init() {
    this.ready ??= (async () => {
      const sql = this.sql;
      await sql`CREATE TABLE IF NOT EXISTS songs (
        id text PRIMARY KEY, title text NOT NULL, duration_ms bigint NOT NULL,
        revision bigint NOT NULL, published_at bigint NOT NULL, data jsonb NOT NULL)`;
      await sql`CREATE TABLE IF NOT EXISTS notes (
        id text PRIMARY KEY, song_id text NOT NULL, at_ms bigint NOT NULL,
        created_at bigint NOT NULL, data jsonb NOT NULL)`;
      await sql`CREATE INDEX IF NOT EXISTS notes_song_idx ON notes (song_id)`;
      await sql`CREATE TABLE IF NOT EXISTS login_attempts (
        key text PRIMARY KEY, count int NOT NULL, window_start bigint NOT NULL)`;
      await sql`CREATE TABLE IF NOT EXISTS setlists (
        id text PRIMARY KEY, name text NOT NULL, data jsonb NOT NULL)`;
    })().catch((e) => {
      this.ready = null;
      throw e;
    });
    return this.ready;
  }
  async listSongs(): Promise<SongSummary[]> {
    await this.init();
    const rows = await this
      .sql`SELECT id, title, duration_ms, revision, published_at FROM songs ORDER BY lower(title)`;
    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      duration_ms: Number(r.duration_ms),
      revision: Number(r.revision),
      published_at: Number(r.published_at),
    }));
  }
  async getSong(id: string) {
    await this.init();
    const rows = await this.sql`SELECT data FROM songs WHERE id = ${id}`;
    return rows.length ? (rows[0].data as SharedSong) : null;
  }
  async putSong(song: SharedSong) {
    await this.init();
    await this.sql`INSERT INTO songs (id, title, duration_ms, revision, published_at, data)
      VALUES (${song.id}, ${song.title}, ${song.duration_ms}, ${song.revision}, ${song.published_at}, ${JSON.stringify(song)}::jsonb)
      ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, duration_ms = EXCLUDED.duration_ms,
        revision = EXCLUDED.revision, published_at = EXCLUDED.published_at, data = EXCLUDED.data`;
  }
  async deleteSong(id: string) {
    await this.init();
    await this.sql`DELETE FROM notes WHERE song_id = ${id}`;
    await this.sql`DELETE FROM songs WHERE id = ${id}`;
  }
  async listNotes(songId: string) {
    await this.init();
    const rows = await this
      .sql`SELECT data FROM notes WHERE song_id = ${songId} ORDER BY at_ms, created_at`;
    return rows.map((r) => r.data as Note);
  }
  async getNote(songId: string, id: string) {
    await this.init();
    const rows = await this
      .sql`SELECT data FROM notes WHERE id = ${id} AND song_id = ${songId}`;
    return rows.length ? (rows[0].data as Note) : null;
  }
  async putNote(note: Note) {
    await this.init();
    await this.sql`INSERT INTO notes (id, song_id, at_ms, created_at, data)
      VALUES (${note.id}, ${note.song_id}, ${note.at_ms}, ${note.created_at}, ${JSON.stringify(note)}::jsonb)
      ON CONFLICT (id) DO UPDATE SET at_ms = EXCLUDED.at_ms, data = EXCLUDED.data
      WHERE notes.song_id = EXCLUDED.song_id`;
  }
  async deleteNote(songId: string, id: string) {
    await this.init();
    const rows = await this
      .sql`DELETE FROM notes WHERE id = ${id} AND song_id = ${songId} RETURNING id`;
    return rows.length > 0;
  }
  async listSetlists() {
    await this.init();
    const rows = await this
      .sql`SELECT data FROM setlists ORDER BY lower(name)`;
    return rows.map((r) => r.data as Setlist);
  }
  async putSetlist(list: Setlist) {
    await this.init();
    await this.sql`INSERT INTO setlists (id, name, data)
      VALUES (${list.id}, ${list.name}, ${JSON.stringify(list)}::jsonb)
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, data = EXCLUDED.data`;
  }
  async deleteSetlist(id: string) {
    await this.init();
    const rows = await this
      .sql`DELETE FROM setlists WHERE id = ${id} RETURNING id`;
    return rows.length > 0;
  }
  async countAttempt(key: string, now: number, windowMs: number) {
    await this.init();
    const rows = await this.sql`INSERT INTO login_attempts (key, count, window_start)
      VALUES (${key}, 1, ${now})
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN login_attempts.window_start <= ${now - windowMs} THEN 1 ELSE login_attempts.count + 1 END,
        window_start = CASE WHEN login_attempts.window_start <= ${now - windowMs} THEN ${now} ELSE login_attempts.window_start END
      RETURNING count`;
    return Number(rows[0].count);
  }
}
