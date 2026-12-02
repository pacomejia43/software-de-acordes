// Explicit online preparation only. Inference never invokes this script.
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createWriteStream, createReadStream } from "node:fs";

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");
const target = path.join(root, ".local/runtime/separator");
const sha = async (file) => {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
};
await fs.mkdir(target, { recursive: true });
const python = path.join(
  target,
  "py",
  process.platform === "win32" ? "python.exe" : "bin/python3",
);
try {
  await fs.access(python);
} catch {
  const installRoot = path.join(root, ".local/separation-python");
  await run(
    "uv",
    ["python", "install", "3.12.13", "--install-dir", installRoot, "--no-bin"],
    { windowsHide: true },
  );
  const installations = (await fs.readdir(installRoot)).filter((n) =>
    n.startsWith("cpython-3.12.13-"),
  );
  if (installations.length !== 1)
    throw new Error("No se encontró Python standalone 3.12.13");
  await fs.cp(
    path.join(installRoot, installations[0]),
    path.join(target, "py"),
    { recursive: true, dereference: true },
  );
}
const pipArgs = [
  "pip",
  "install",
  "--python",
  python,
  "--system",
  "--break-system-packages",
  "--link-mode",
  "copy",
];
const intelMac = process.platform === "darwin" && process.arch === "x64";
const torch = intelMac ? "2.2.2" : "2.10.0";
console.log(`Preparando Demucs local, PyTorch ${torch} por CPU...`);
await run(
  "uv",
  [
    ...pipArgs,
    ...(process.platform === "darwin"
      ? []
      : ["--index-url", "https://download.pytorch.org/whl/cpu"]),
    `torch==${torch}`,
  ],
  { windowsHide: true },
);
await run(
  "uv",
  [...pipArgs, "demucs==4.1.0", `numpy==${intelMac ? "1.26.4" : "2.2.6"}`],
  { windowsHide: true },
);
await fs.copyFile(
  path.join(root, "scripts/separator/worker.py"),
  path.join(target, "worker.py"),
);
const modelDir = path.join(target, "model");
await fs.mkdir(modelDir, { recursive: true });
const model = path.join(modelDir, "955717e8.safetensors");
const modelHash =
  "d9fa14133cfcc034a6758923bb3a8ca9f8dfd0b582134643bbf83f72c17576dd";
let valid = false;
try {
  valid = (await sha(model)) === modelHash;
} catch {}
const modelUrl =
  "https://huggingface.co/adefossez/HTDemucs/resolve/cbc8a9b1a87023b7fd74e7b3412e6321c0eab003/955717e8.safetensors";
if (!valid) {
  console.log("Descargando el modelo fijado para uso local (84 MB)...");
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`Descarga del modelo: ${response.status}`);
  const temporary = `${model}.partial`;
  await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary));
  if ((await sha(temporary)) !== modelHash)
    throw new Error("El SHA-256 del modelo no coincide");
  await fs.rename(temporary, model);
}
const installed = await run("uv", ["pip", "freeze", "--python", python], {
  windowsHide: true,
});
await fs.writeFile(
  path.join(target, "requirements-installed.txt"),
  installed.stdout,
);
await fs.writeFile(
  path.join(target, "manifest.json"),
  JSON.stringify(
    {
      schema_version: 1,
      engine: "htdemucs-4.1.0-cpu-v2",
      python: path.relative(target, python).replaceAll("\\", "/"),
      worker: "worker.py",
      worker_sha256: await sha(path.join(target, "worker.py")),
      model: "model/955717e8.safetensors",
      model_sha256: modelHash,
      model_url: modelUrl,
      python_version: "3.12.13",
      demucs_version: "4.1.0",
      torch_version: torch,
      platform: process.platform,
      arch: process.arch,
      weights_notice:
        "Demucs code MIT; model weight licensing is separate and unclear per upstream. Local evaluation only; do not assume MIT redistribution rights for weights.",
    },
    null,
    2,
  ),
);
console.log(`Separador local preparado: ${target}`);
