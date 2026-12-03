import type { VercelRequest, VercelResponse } from "@vercel/node";
import { respond } from "../server/runtime.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const out = await respond(req);
    res.setHeader("Cache-Control", "no-store");
    res.status(out.status).json(out.body);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error interno del servidor." });
  }
}
