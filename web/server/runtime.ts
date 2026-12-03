import type { IncomingMessage } from "node:http";
import { LIMITS } from "../shared/model.js";
import { handle, type Env, type Res } from "./handler.js";
import { MemoryStore, type Store } from "./store.js";

let cached: Store | null = null;
export async function store(): Promise<Store> {
  if (cached) return cached;
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!url) {
    if (process.env.VERCEL)
      throw new Error("Falta DATABASE_URL: conecta la base de datos Neon.");
    return (cached = new MemoryStore());
  }
  const { NeonStore } = await import("./neon.js");
  return (cached = new NeonStore(url));
}

export function env(): Env {
  return {
    PUBLISH_KEY: process.env.PUBLISH_KEY,
    BAND_PIN: process.env.BAND_PIN,
  };
}

export async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > LIMITS.bodyBytes) throw new Error("body-too-large");
    chunks.push(chunk as Buffer);
  }
  if (!size) return null;
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function respond(req: IncomingMessage): Promise<Res> {
  let body: unknown = null;
  if (req.method !== "GET" && req.method !== "DELETE") {
    try {
      body = await readBody(req);
    } catch (e) {
      return {
        status: (e as Error).message === "body-too-large" ? 413 : 400,
        body: { error: "Cuerpo de la petición no válido." },
      };
    }
  }
  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(req.headers))
    headers[k] = Array.isArray(v) ? v[0] : v;
  return handle(
    {
      method: req.method ?? "GET",
      path: new URL(req.url ?? "/", "http://x").pathname,
      headers,
      body,
      ip: headers["x-forwarded-for"]?.split(",")[0].trim(),
    },
    await store(),
    env(),
  );
}
