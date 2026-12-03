import type {
  Note,
  Setlist,
  SharedSong,
  SongSummary,
} from "../shared/model";

const TOKEN_KEY = "visor.session";
export const AUTH_EVENT = "visor-auth-required";

export const hasSession = () => !!localStorage.getItem(TOKEN_KEY);
export const clearSession = () => localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = localStorage.getItem(TOKEN_KEY);
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { "x-band-token": token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Sin conexión con el servidor.", 0);
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== "/login") {
    clearSession();
    dispatchEvent(new Event(AUTH_EVENT));
  }
  if (!response.ok)
    throw new ApiError(
      (data as { error?: string }).error ?? "Error del servidor.",
      response.status,
    );
  return data as T;
}

export const api = {
  /** Public: tells whether the server asks for the band PIN. */
  session: () => call<{ pin_required: boolean }>("GET", "/session"),
  login: async (pin: string) => {
    const result = await call<{ token: string }>("POST", "/login", { pin });
    localStorage.setItem(TOKEN_KEY, result.token);
  },
  songs: () => call<SongSummary[]>("GET", "/songs"),
  song: (id: string) => call<SharedSong>("GET", `/songs/${id}`),
  notes: (id: string) => call<Note[]>("GET", `/songs/${id}/notes`),
  addNote: (id: string, note: Omit<Note, "song_id" | "created_at" | "updated_at">) =>
    call<Note>("POST", `/songs/${id}/notes`, note),
  editNote: (note: Note) =>
    call<Note>("PUT", `/songs/${note.song_id}/notes/${note.id}`, note),
  deleteNote: (note: Note) =>
    call<{ ok: true }>("DELETE", `/songs/${note.song_id}/notes/${note.id}`),
  setlists: () => call<Setlist[]>("GET", "/setlists"),
  saveSetlist: (list: Pick<Setlist, "id" | "name" | "song_ids">) =>
    call<Setlist>("PUT", `/setlists/${list.id}`, list),
  deleteSetlist: (id: string) => call<{ ok: true }>("DELETE", `/setlists/${id}`),
};

export const newId = () =>
  (crypto.randomUUID?.() ?? `${Date.now()}${Math.random().toString(36).slice(2)}`)
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 40);
