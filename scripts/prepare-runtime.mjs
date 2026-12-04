// Explicit developer setup only: the application never runs this downloader.
import fs from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { execFileSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const runtime = path.join(root, ".local/runtime");
const cache = path.join(root, ".local/downloads");
const ext = process.platform === "win32" ? ".exe" : "";
const whisperRelease = "b5907";
const modelHash =
  "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b";
const wantModel =
  process.argv.includes("--model") &&
  process.argv[process.argv.indexOf("--model") + 1] === "small";
if (!["win32", "linux", "darwin"].includes(process.platform))
  throw new Error("Unsupported desktop platform");
if (process.platform === "win32" && process.arch !== "x64")
  throw new Error("Windows build currently targets x64");
await fs.mkdir(runtime, { recursive: true });
await fs.mkdir(cache, { recursive: true });
const exists = async (p) => {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
};
function run(exe, args) {
  return execFileSync(exe, args, {
    cwd: root,
    windowsHide: true,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 8 * 1024 * 1024,
  });
}
async function sha(file) {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}
async function fetchFile(url, destination, hash) {
  if (await exists(destination)) {
    if (!hash || (await sha(destination)) === hash) return;
    throw new Error(`Cached file has wrong checksum: ${destination}`);
  }
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  const temporary = destination + ".part";
  await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary));
  if (hash && (await sha(temporary)) !== hash)
    throw new Error(`Download checksum mismatch: ${destination}`);
  await fs.rename(temporary, destination);
}
async function onPath(name) {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    const candidate = path.join(dir, name + ext);
    if (await exists(candidate)) return fs.realpath(candidate);
  }
  return null;
}
for (const tool of ["ffmpeg", "ffprobe"]) {
  const destination = path.join(runtime, tool + ext);
  if (!(await exists(destination))) {
    const source = await onPath(tool);
    if (!source)
      throw new Error(
        `Install ${tool} first (FFmpeg package), then rerun setup.`,
      );
    await fs.copyFile(source, destination);
    if (ext === "") await fs.chmod(destination, 0o755);
  }
}
// Transponer el audio sin deformar la voz requiere el filtro «rubberband» de FFmpeg.
{
  const ffmpegPath = path.join(runtime, "ffmpeg" + ext);
  const filters = execFileSync(ffmpegPath, ["-hide_banner", "-filters"], {
    encoding: "utf8",
  });
  if (!/\brubberband\b/.test(filters)) {
    const message =
      "Este FFmpeg no incluye el filtro «rubberband»: los acordes se transponen, pero el audio no. " +
      "Usa una build con rubberband: Windows «full» de gyan.dev (winget install Gyan.FFmpeg) o " +
      "Linux «apt install ffmpeg»; en macOS depende de la build de FFmpeg. " +
      `Después borra ${ffmpegPath} y repite la preparación.`;
    if (process.argv.includes("--require-rubberband")) throw new Error(message);
    console.warn(`AVISO: ${message}`);
  } else console.log("FFmpeg incluye rubberband: transposición de audio disponible.");
}
const whisperExe =
  process.platform === "win32"
    ? path.join(runtime, "whisper/Release/whisper-cli.exe")
    : path.join(runtime, "whisper/bin/whisper-cli");
if (!(await exists(whisperExe))) {
  if (process.platform === "win32") {
    const archive = path.join(cache, `whisper-${whisperRelease}.zip`);
    await fetchFile(
      `https://github.com/ggml-org/whisper.cpp/releases/download/${whisperRelease}/whisper-bin-x64.zip`,
      archive,
    );
    const quote = (s) => "'" + s.replaceAll("'", "''") + "'";
    run("C:\\Program Files\\PowerShell\\7\\pwsh.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `Expand-Archive -LiteralPath ${quote(archive)} -DestinationPath ${quote(path.join(runtime, "whisper"))} -Force`,
    ]);
  } else {
    const archive = path.join(cache, `whisper-${whisperRelease}.tar.gz`);
    const source = path.join(cache, `whisper-source-${whisperRelease}`);
    const build = path.join(source, "build");
    await fetchFile(
      `https://github.com/ggml-org/whisper.cpp/archive/refs/tags/${whisperRelease}.tar.gz`,
      archive,
    );
    await fs.mkdir(source, { recursive: true });
    run("tar", ["-xzf", archive, "--strip-components=1", "-C", source]);
    run("cmake", [
      "-S",
      source,
      "-B",
      build,
      "-DCMAKE_BUILD_TYPE=Release",
      "-DBUILD_SHARED_LIBS=OFF",
      "-DGGML_BACKEND_DL=OFF",
      "-DGGML_NATIVE=OFF",
      "-DGGML_METAL=OFF",
      "-DGGML_CUDA=OFF",
      "-DGGML_OPENMP=OFF",
      "-DWHISPER_BUILD_TESTS=OFF",
    ]);
    run("cmake", [
      "--build",
      build,
      "--config",
      "Release",
      "--target",
      "whisper-cli",
      "-j",
      "3",
    ]);
    await fs.mkdir(path.dirname(whisperExe), { recursive: true });
    await fs.copyFile(path.join(build, "bin/whisper-cli"), whisperExe);
    await fs.chmod(whisperExe, 0o755);
  }
}
const ytdlp = path.join(runtime, "yt-dlp" + ext);
if (!(await exists(ytdlp))) {
  const asset =
    process.platform === "win32"
      ? "yt-dlp.exe"
      : process.platform === "darwin"
        ? "yt-dlp_macos"
        : process.arch === "arm64"
          ? "yt-dlp_linux_aarch64"
          : "yt-dlp_linux";
  await fetchFile(
    `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`,
    ytdlp,
  );
  if (!ext) await fs.chmod(ytdlp, 0o755);
}
const deno = path.join(runtime, "deno" + ext);
if (!(await exists(deno))) {
  const source = await onPath("deno");
  if (!source)
    throw new Error(
      "Install Deno and rerun setup. No JavaScript runtime is fetched silently.",
    );
  await fs.copyFile(source, deno);
  if (!ext) await fs.chmod(deno, 0o755);
}
const licenses = path.join(runtime, "licenses");
await fs.mkdir(licenses, { recursive: true });
for (const font of ["dm-sans", "dm-serif-display", "ibm-plex-mono"]) {
  const source = path.join(root, "node_modules/@fontsource", font, "LICENSE");
  if (await exists(source))
    await fs.copyFile(source, path.join(licenses, `${font}-OFL.txt`));
}
for (const [name, url] of [
  [
    "whisper.cpp-MIT.txt",
    `https://raw.githubusercontent.com/ggml-org/whisper.cpp/${whisperRelease}/LICENSE`,
  ],
  [
    "OpenAI-Whisper-MIT.txt",
    "https://raw.githubusercontent.com/openai/whisper/main/LICENSE",
  ],
  [
    "yt-dlp-UNLICENSE.txt",
    "https://raw.githubusercontent.com/yt-dlp/yt-dlp/master/LICENSE",
  ],
  [
    "Deno-MIT.txt",
    "https://raw.githubusercontent.com/denoland/deno/main/LICENSE.md",
  ],
  [
    "FFmpeg-GPLv3.txt",
    "https://raw.githubusercontent.com/FFmpeg/FFmpeg/master/COPYING.GPLv3",
  ],
])
  await fetchFile(url, path.join(licenses, name));
await fs.writeFile(
  path.join(licenses, "SOURCES.txt"),
  `Native runtime inventory\nWhisper: https://github.com/ggml-org/whisper.cpp/tree/${whisperRelease}\nyt-dlp: https://github.com/yt-dlp/yt-dlp\nDeno: https://github.com/denoland/deno\nFFmpeg: https://ffmpeg.org/download.html ; build configuration below and original system distribution apply.\nRedistribution must include the corresponding source and notices required by each actual build. macOS/Linux system FFmpeg builds can require local shared libraries.\n`,
);
const versions = {};
for (const [name, file, args] of [
  ["ffmpeg", path.join(runtime, "ffmpeg" + ext), ["-version"]],
  ["ffprobe", path.join(runtime, "ffprobe" + ext), ["-version"]],
  ["whisper", whisperExe, ["--version"]],
  ["yt-dlp", ytdlp, ["--version"]],
  ["deno", deno, ["--version"]],
]) {
  versions[name] = run(file, args).trim();
}
async function walk(dir) {
  const files = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (entry.name !== "manifest.json")
      files.push({
        path: path.relative(runtime, full).replaceAll("\\", "/"),
        sha256: await sha(full),
        bytes: (await fs.stat(full)).size,
      });
  }
  return files;
}
await fs.writeFile(
  path.join(runtime, "manifest.json"),
  JSON.stringify(
    {
      platform: process.platform,
      arch: process.arch,
      prepared_at: new Date().toISOString(),
      whisper_release: whisperRelease,
      versions,
      files: await walk(runtime),
    },
    null,
    2,
  ),
);
if (wantModel) {
  const models = path.join(root, ".local/models");
  await fs.mkdir(models, { recursive: true });
  await fetchFile(
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin",
    path.join(models, "ggml-small.bin"),
    modelHash,
  );
  await fs.writeFile(
    path.join(models, "catalog.json"),
    JSON.stringify(
      {
        name: "Whisper small multilingual",
        file: "ggml-small.bin",
        sha256: modelHash,
        source: "https://huggingface.co/ggerganov/whisper.cpp",
        license: "MIT",
      },
      null,
      2,
    ),
  );
}
console.log(
  `Runtime prepared: ${runtime}${wantModel ? " (small model verified)" : ""}`,
);
