import { LIMITS } from "../shared/model.js";
import {
  ValidationError,
  parseNoteInput,
  parseSetlist,
  parseSong,
  validId,
} from "../shared/validate.js";
import { issueToken, same, validToken } from "./auth.js";
import { summary, type Store } from "./store.js";

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_MAX_PER_IP = 8;
export const LOGIN_MAX_TOTAL = 60;

export interface Req {
  method: string;
  path: string;
  headers: Record<string, string | undefined>;
  body: unknown;
  ip?: string;
}
export interface Res {
  status: number;
  body: unknown;
}
export interface Env {
  /** Required to publish or delete songs from the desktop app. */
  PUBLISH_KEY?: string;
  /** PIN or password the band types once per device. Unset = open (dev only). */
  BAND_PIN?: string;
}

const json = (status: number, body: unknown): Res => ({ status, body });
const fail = (status: number, error: string): Res => json(status, { error });

export async function handle(
  req: Req,
  store: Store,
  env: Env,
  now = Date.now(),
): Promise<Res> {
  try {
    const parts = req.path.replace(/^\/api\/?/, "").split("/").filter(Boolean);
    const [area, id, sub, subId] = parts;
    const method = req.method.toUpperCase();
    const isPublish =
      area === "songs" && id && !sub && (method === "PUT" || method === "DELETE");

    if (isPublish) {
      if (!env.PUBLISH_KEY)
        return fail(503, "La publicación no está configurada en el servidor.");
      if (!same(req.headers["x-publish-key"], env.PUBLISH_KEY))
        return fail(401, "Llave de publicación incorrecta.");
    } else if (area === "session" && method === "GET") {
      return json(200, { pin_required: !!env.BAND_PIN });
    } else if (area === "login" && method === "POST") {
      if (!env.BAND_PIN || !env.PUBLISH_KEY)
        return fail(503, "El acceso con PIN no está configurado en el servidor.");
      const ip = (req.ip ?? "desconocida").slice(0, 64);
      const [mine, all] = await Promise.all([
        store.countAttempt(`ip:${ip}`, now, LOGIN_WINDOW_MS),
        store.countAttempt("all", now, LOGIN_WINDOW_MS),
      ]);
      if (mine > LOGIN_MAX_PER_IP || all > LOGIN_MAX_TOTAL)
        return fail(429, "Demasiados intentos. Espera unos minutos.");
      const pin = (req.body as { pin?: unknown } | null)?.pin;
      if (typeof pin !== "string" || !same(pin, env.BAND_PIN))
        return fail(401, "PIN incorrecto.");
      return json(200, issueToken(env.BAND_PIN, env.PUBLISH_KEY, now));
    } else if (
      env.BAND_PIN &&
      !(
        env.PUBLISH_KEY &&
        validToken(req.headers["x-band-token"], env.BAND_PIN, env.PUBLISH_KEY, now)
      )
    ) {
      return fail(401, "Escribe el PIN de la banda.");
    }

    if (area === "songs" && !id && method === "GET")
      return json(200, await store.listSongs());

    if (area === "songs" && id && !sub) {
      validId(id, "La canción");
      if (method === "GET") {
        const song = await store.getSong(id);
        return song ? json(200, song) : fail(404, "Canción no encontrada.");
      }
      if (method === "PUT") {
        const songs = await store.listSongs();
        if (songs.length >= LIMITS.songs && !songs.some((s) => s.id === id))
          return fail(409, "Se alcanzó el máximo de canciones.");
        const song = parseSong(req.body, id, now);
        await store.putSong(song);
        return json(200, summary(song));
      }
      if (method === "DELETE") {
        await store.deleteSong(id);
        return json(200, { ok: true });
      }
    }

    if (area === "songs" && id && sub === "notes") {
      validId(id, "La canción");
      if (!(await store.getSong(id))) return fail(404, "Canción no encontrada.");
      if (!subId && method === "GET") return json(200, await store.listNotes(id));
      if (!subId && method === "POST") {
        const body = req.body as { id?: unknown } | null;
        const noteId = validId(body?.id, "El identificador de la nota");
        if (await store.getNote(id, noteId))
          return fail(409, "La nota ya existe.");
        if ((await store.listNotes(id)).length >= LIMITS.notesPerSong)
          return fail(409, "Esta canción alcanzó el máximo de notas.");
        const note = parseNoteInput(req.body, id, noteId, now);
        await store.putNote(note);
        return json(201, note);
      }
      if (subId && method === "PUT") {
        validId(subId, "La nota");
        const previous = await store.getNote(id, subId);
        if (!previous) return fail(404, "Nota no encontrada.");
        const note = parseNoteInput(req.body, id, subId, now, previous.created_at);
        await store.putNote(note);
        return json(200, note);
      }
      if (subId && method === "DELETE") {
        validId(subId, "La nota");
        return (await store.deleteNote(id, subId))
          ? json(200, { ok: true })
          : fail(404, "Nota no encontrada.");
      }
    }

    if (area === "setlists") {
      if (!id && method === "GET") return json(200, await store.listSetlists());
      if (id && method === "PUT") {
        validId(id, "El setlist");
        const lists = await store.listSetlists();
        if (lists.length >= LIMITS.setlists && !lists.some((l) => l.id === id))
          return fail(409, "Se alcanzó el máximo de setlists.");
        const list = parseSetlist(req.body, id, now);
        await store.putSetlist(list);
        return json(200, list);
      }
      if (id && method === "DELETE") {
        validId(id, "El setlist");
        return (await store.deleteSetlist(id))
          ? json(200, { ok: true })
          : fail(404, "Setlist no encontrado.");
      }
    }

    return fail(404, "Ruta no encontrada.");
  } catch (e) {
    if (e instanceof ValidationError) return fail(400, e.message);
    console.error(e);
    return fail(500, "Error interno del servidor.");
  }
}
