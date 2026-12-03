import { createServer } from "node:http";
import { respond } from "./runtime.js";

createServer(async (req, res) => {
  const out = await respond(req);
  res.writeHead(out.status, { "content-type": "application/json" });
  res.end(JSON.stringify(out.body));
}).listen(Number(process.env.PORT ?? 3001), "127.0.0.1", () =>
  console.log("API de desarrollo en http://127.0.0.1:3001 (memoria)"),
);
