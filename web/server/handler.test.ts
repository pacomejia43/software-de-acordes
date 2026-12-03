import { beforeEach, describe, expect, it } from "vitest";
import { handle, type Env } from "./handler.js";
import { MemoryStore } from "./store.js";

const song = {
  title: "Prueba",
  duration_ms: 60000,
  revision: 3,
  lyrics: [{ start_ms: 0, end_ms: 4000, text: "hola mundo", words: [] }],
  chords: [
    {
      start_ms: 0,
      end_ms: 4000,
      root: 0,
      quality: "maj",
      label: "C",
      score: 0.9,
      evidence_kind: "audio",
      engine_version: "x",
    },
  ],
  practice: { transpose: 0, capo: 0, bpm: 100, beats_per_bar: 4 },
};
const note = { role: "bateria", kind: "corte", text: "Corte seco", at_ms: 1000 };
let store: MemoryStore;
const env: Env = { PUBLISH_KEY: "llave" };
const call = (
  method: string,
  path: string,
  body: unknown = null,
  headers: Record<string, string> = {},
  e: Env = env,
) => handle({ method, path, body, headers }, store, e, 1000);
const publish = () =>
  call("PUT", "/api/songs/s1", song, { "x-publish-key": "llave" });

beforeEach(() => {
  store = new MemoryStore();
});

describe("publicación", () => {
  it("exige la llave y guarda solo los campos conocidos", async () => {
    expect((await call("PUT", "/api/songs/s1", song)).status).toBe(401);
    expect(
      (await call("PUT", "/api/songs/s1", song, { "x-publish-key": "mala" }))
        .status,
    ).toBe(401);
    expect((await publish()).status).toBe(200);
    const stored = await call("GET", "/api/songs/s1");
    expect(stored.status).toBe(200);
    expect((stored.body as { chords: { engine_version: string }[] }).chords[0].engine_version).toBe("");
    expect((await call("GET", "/api/songs")).body).toHaveLength(1);
  });
  it("rechaza publicar si el servidor no tiene llave configurada", async () => {
    const r = await call("PUT", "/api/songs/s1", song, {}, {});
    expect(r.status).toBe(503);
  });
  it("valida identificadores y tiempos", async () => {
    const bad = { ...song, lyrics: [{ start_ms: -1, end_ms: 2, text: "x" }] };
    expect(
      (await call("PUT", "/api/songs/s1", bad, { "x-publish-key": "llave" })).status,
    ).toBe(400);
    expect(
      (await call("PUT", "/api/songs/a%20b", song, { "x-publish-key": "llave" })).status,
    ).toBe(400);
  });
});

describe("notas", () => {
  beforeEach(async () => {
    await publish();
  });
  it("crea, edita y borra sin llave de publicación", async () => {
    const created = await call("POST", "/api/songs/s1/notes", { ...note, id: "n1" });
    expect(created.status).toBe(201);
    expect(
      (await call("POST", "/api/songs/s1/notes", { ...note, id: "n1" })).status,
    ).toBe(409);
    const edited = await call("PUT", "/api/songs/s1/notes/n1", {
      ...note,
      text: "Remate",
      kind: "remate",
    });
    expect(edited.status).toBe(200);
    expect((await call("GET", "/api/songs/s1/notes")).body).toHaveLength(1);
    expect((await call("DELETE", "/api/songs/s1/notes/n1")).status).toBe(200);
    expect((await call("DELETE", "/api/songs/s1/notes/n1")).status).toBe(404);
  });
  it("rechaza roles, tipos y textos inválidos", async () => {
    for (const bad of [
      { ...note, role: "dj" },
      { ...note, kind: "otro" },
      { ...note, text: " " },
      { ...note, text: "x".repeat(501) },
    ])
      expect(
        (await call("POST", "/api/songs/s1/notes", { ...bad, id: "n2" })).status,
      ).toBe(400);
  });
  it("no permite notas en canciones inexistentes ni cruzar canciones", async () => {
    expect(
      (await call("POST", "/api/songs/zz/notes", { ...note, id: "n3" })).status,
    ).toBe(404);
    await call("POST", "/api/songs/s1/notes", { ...note, id: "n4" });
    await call("PUT", "/api/songs/s2", song, { "x-publish-key": "llave" });
    expect((await call("DELETE", "/api/songs/s2/notes/n4")).status).toBe(404);
  });
  it("borra las notas al borrar la canción", async () => {
    await call("POST", "/api/songs/s1/notes", { ...note, id: "n5" });
    await call("DELETE", "/api/songs/s1", null, { "x-publish-key": "llave" });
    expect(store.notes.size).toBe(0);
  });
});

describe("setlists", () => {
  it("guarda, quita duplicados y borra", async () => {
    const r = await call("PUT", "/api/setlists/l1", {
      name: "Sábado",
      song_ids: ["s1", "s2", "s1"],
    });
    expect((r.body as { song_ids: string[] }).song_ids).toEqual(["s1", "s2"]);
    expect((await call("GET", "/api/setlists")).body).toHaveLength(1);
    expect((await call("DELETE", "/api/setlists/l1")).status).toBe(200);
    expect(
      (await call("PUT", "/api/setlists/l1", { name: "", song_ids: [] })).status,
    ).toBe(400);
  });
});

describe("PIN de la banda", () => {
  const guarded: Env = { PUBLISH_KEY: "llave", BAND_PIN: "482913" };
  const login = (pin: string, ip = "1.1.1.1", at = 1000) =>
    handle({ method: "POST", path: "/api/login", body: { pin }, headers: {}, ip }, store, guarded, at);

  it("anuncia si se necesita PIN", async () => {
    expect((await call("GET", "/api/session", null, {}, guarded)).body).toEqual({ pin_required: true });
    expect((await call("GET", "/api/session", null, {}, env)).body).toEqual({ pin_required: false });
  });
  it("sin sesión no deja leer ni escribir; con sesión sí", async () => {
    expect((await call("GET", "/api/songs", null, {}, guarded)).status).toBe(401);
    expect((await call("GET", "/api/setlists", null, { "x-band-token": "1.abc" }, guarded)).status).toBe(401);
    const ok = await login("482913");
    expect(ok.status).toBe(200);
    const { token } = ok.body as { token: string };
    expect((await call("GET", "/api/songs", null, { "x-band-token": token }, guarded)).status).toBe(200);
    expect((await call("GET", "/api/songs", null, { "x-band-token": token + "0" }, guarded)).status).toBe(401);
  });
  it("rechaza PIN incorrecto y sesiones vencidas o de otro PIN", async () => {
    expect((await login("000000")).status).toBe(401);
    const { token } = (await login("482913")).body as { token: string };
    const later = 1000 + 31 * 24 * 3600 * 1000;
    expect(
      (await handle({ method: "GET", path: "/api/songs", body: null, headers: { "x-band-token": token } }, store, guarded, later)).status,
    ).toBe(401);
    const changed: Env = { ...guarded, BAND_PIN: "999999" };
    expect((await call("GET", "/api/songs", null, { "x-band-token": token }, changed)).status).toBe(401);
  });
  it("limita los intentos por IP y se recupera pasada la ventana", async () => {
    for (let i = 0; i < 8; i++) expect((await login("000000", "9.9.9.9")).status).toBe(401);
    expect((await login("482913", "9.9.9.9")).status).toBe(429);
    expect((await login("482913", "8.8.8.8")).status).toBe(200);
    expect((await login("482913", "9.9.9.9", 1000 + 16 * 60 * 1000)).status).toBe(200);
  });
  it("la llave de publicación sigue siendo independiente del PIN", async () => {
    expect((await call("PUT", "/api/songs/s1", song, { "x-publish-key": "llave" }, guarded)).status).toBe(200);
    expect((await call("PUT", "/api/songs/s1", song, { "x-band-token": "x" }, guarded)).status).toBe(401);
  });
});
