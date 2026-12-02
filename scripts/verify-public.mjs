// Integration proof for an already-built public archive. All downloaded audio,
// extracted files, logs, and library data stay in an isolated .local directory.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const exec = promisify(execFile);
const modelSha256 =
  "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b";
const sampleUrl =
  "https://raw.githubusercontent.com/ggml-org/whisper.cpp/b5907/samples/jfk.wav";

async function hash(file) {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest("hex");
}

async function walk(root, relative = "") {
  const files = [];
  for (const entry of await fs.readdir(path.join(root, relative), {
    withFileTypes: true,
  })) {
    const name = path.posix.join(relative, entry.name);
    assert(
      !entry.isSymbolicLink(),
      `Archive contains a symbolic link: ${name}`,
    );
    if (entry.isDirectory()) files.push(...(await walk(root, name)));
    else {
      assert(entry.isFile(), `Archive contains a nonregular entry: ${name}`);
      files.push(name);
    }
  }
  return files.sort();
}

function permitted(file, platform) {
  const resources =
    platform === "darwin" ? "Mis Acordes.app/Contents/Resources/" : "";
  const executable =
    platform === "win32"
      ? "Mis Acordes.exe"
      : platform === "darwin"
        ? "Mis Acordes.app/Contents/MacOS/mis-acordes"
        : "mis-acordes";
  if (["README.md", "THIRD_PARTY.md", "LICENSE", executable].includes(file))
    return true;
  if (platform === "darwin" && file === "Mis Acordes.app/Contents/Info.plist")
    return true;
  if (!file.startsWith(resources)) return false;
  const resource = file.slice(resources.length);
  if (platform === "darwin" && resource === "icon.icns") return true;
  if (["models/ggml-small.bin", "runtime/manifest.json"].includes(resource))
    return true;
  if (
    /^runtime\/licenses\/(?:whisper\.cpp-MIT|OpenAI-Whisper-MIT|ibm-plex-mono-OFL|dm-sans-OFL|dm-serif-display-OFL)\.txt$/.test(
      resource,
    )
  )
    return true;
  if (platform === "win32")
    return /^runtime\/whisper\/Release\/(?:whisper-cli\.exe|whisper\.dll|ggml[-a-z0-9_]*\.dll)$/i.test(
      resource,
    );
  return resource === "runtime/whisper/bin/whisper-cli";
}

export async function verifyPublic({
  root = path.resolve(import.meta.dirname, ".."),
  platform = process.platform,
  arch = process.arch,
  archive,
  cli,
  runId = String(Date.now()),
} = {}) {
  assert(
    ["win32", "linux", "darwin"].includes(platform),
    "Unsupported public verification platform",
  );
  assert(
    ["x64", "arm64"].includes(arch),
    "Unsupported public verification architecture",
  );
  assert(/^[a-zA-Z0-9-]+$/.test(runId), "Unsafe verification run identifier");
  root = await fs.realpath(root);
  archive = path.resolve(
    archive ??
      path.join(
        root,
        ".local/publish",
        `mis-acordes-${platform}-${arch}.${platform === "win32" ? "zip" : "tar.gz"}`,
      ),
  );
  cli = path.resolve(
    cli ??
      path.join(
        root,
        "target/debug",
        `mis-acordes-cli${platform === "win32" ? ".exe" : ""}`,
      ),
  );
  const work = path.join(root, ".local", `public-verification-${runId}`);
  const extraction = path.join(work, "extracted");
  const logs = path.join(work, "logs");
  // mkdir without recursive prevents accidentally reusing a prior library.
  await fs.mkdir(work);
  await fs.mkdir(extraction);
  await fs.mkdir(logs);
  async function run(label, executable, args) {
    try {
      const result = await exec(executable, args, {
        cwd: work,
        windowsHide: true,
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
        timeout: 10 * 60 * 1000,
      });
      await fs.writeFile(path.join(logs, label + ".stdout.log"), result.stdout);
      await fs.writeFile(path.join(logs, label + ".stderr.log"), result.stderr);
      return result;
    } catch (error) {
      await fs.writeFile(
        path.join(logs, label + ".stdout.log"),
        error.stdout ?? "",
      );
      await fs.writeFile(
        path.join(logs, label + ".stderr.log"),
        error.stderr ?? error.message,
      );
      throw error;
    }
  }
  try {
    if (platform === "win32" && process.platform !== "win32")
      await run("extract", "unzip", ["-q", archive, "-d", extraction]);
    else await run("extract", "tar", ["-xf", archive, "-C", extraction]);
    const label = `${platform}-${arch}`;
    assert.deepEqual(
      await fs.readdir(extraction),
      [label],
      "Archive must have one platform folder",
    );
    const output = path.join(extraction, label);
    const resources =
      platform === "darwin"
        ? path.join(output, "Mis Acordes.app/Contents/Resources")
        : output;
    const runtime = path.join(resources, "runtime");
    const manifestFile = path.join(runtime, "manifest.json");
    const manifest = JSON.parse(await fs.readFile(manifestFile, "utf8"));
    assert.equal(manifest.platform, platform);
    assert.equal(manifest.arch, arch);
    assert.deepEqual(manifest.requiredSystemTools, ["ffmpeg", "ffprobe"]);
    const actual = await walk(output);
    for (const file of actual)
      assert(
        permitted(file, platform),
        `Unexpected public archive file: ${file}`,
      );
    const manifestRelative = path
      .relative(output, manifestFile)
      .replaceAll("\\", "/");
    assert.deepEqual(
      [...manifest.files.map((file) => file.path), manifestRelative].sort(),
      actual,
      "Manifest must cover every payload exactly once",
    );
    for (const item of manifest.files) {
      assert.equal(
        path.posix.normalize(item.path),
        item.path,
        "Manifest path must be normalized",
      );
      assert(
        !item.path.startsWith("/") &&
          !item.path.split("/").includes("..") &&
          !item.path.includes("\\"),
        "Unsafe manifest path",
      );
      const file = path.join(output, item.path);
      assert.equal(
        (await fs.stat(file)).size,
        item.bytes,
        `Byte size mismatch: ${item.path}`,
      );
      assert.equal(
        await hash(file),
        item.sha256,
        `Checksum mismatch: ${item.path}`,
      );
    }
    const model = path.join(resources, "models/ggml-small.bin");
    assert.equal(
      await hash(model),
      modelSha256,
      "Whisper small model must match the pinned official checksum",
    );
    const data = path.join(work, "data");
    const baseArgs = ["--data-dir", data, "--runtime", runtime];
    const doctor = JSON.parse(
      (await run("doctor", cli, [...baseArgs, "doctor"])).stdout,
    );
    const whisper = doctor.tools.find((tool) => tool.name === "Whisper");
    assert(whisper?.available, "Extracted Whisper must be available");
    assert.equal(
      await fs.realpath(whisper.path),
      await fs.realpath(
        path.join(
          runtime,
          platform === "win32"
            ? "whisper/Release/whisper-cli.exe"
            : "whisper/bin/whisper-cli",
        ),
      ),
    );
    assert(doctor.model.available, "Extracted model must be available");
    assert.equal(
      await fs.realpath(doctor.model.path),
      await fs.realpath(model),
    );
    assert.equal(
      doctor.separation.available,
      false,
      "Opaque separator payload must not be bundled",
    );
    for (const name of ["FFmpeg", "FFprobe"]) {
      const tool = doctor.tools.find((item) => item.name === name);
      assert(tool?.available, `${name} must be supplied by the system PATH`);
      const location = path.relative(output, await fs.realpath(tool.path));
      assert(
        location.startsWith("..") || path.isAbsolute(location),
        `${name} must not come from the public archive`,
      );
      assert(
        !path
          .resolve(tool.path)
          .toLowerCase()
          .startsWith(
            path.join(root, ".local/runtime").toLowerCase() + path.sep,
          ),
        `${name} must not use the development runtime`,
      );
    }
    const version = await run("whisper-version", whisper.path, ["--version"]);
    const configured = JSON.parse(
      (
        await run("settings", cli, [
          ...baseArgs,
          "settings",
          "--language",
          "en",
        ])
      ).stdout,
    );
    if (doctor.transcription_thread_limit != null)
      assert(
        configured.threads <= doctor.transcription_thread_limit,
        "Saved CPU threads must respect the platform's transcription limit",
      );
    const response = await fetch(sampleUrl);
    assert(
      response.ok && response.body,
      `JFK sample download failed: ${response.status}`,
    );
    const sample = path.join(work, "jfk.wav");
    await pipeline(Readable.fromWeb(response.body), createWriteStream(sample));
    const analysisStarted = Date.now();
    const song = JSON.parse(
      (await run("analysis", cli, [...baseArgs, "analyze-file", sample]))
        .stdout,
    );
    const analysisElapsedMs = Date.now() - analysisStarted;
    const transcript = song.lyrics
      .map((segment) => segment.text)
      .join(" ")
      .trim();
    assert.match(
      transcript
        .toLowerCase()
        .replace(/[^a-z\s]/g, "")
        .replace(/\s+/g, " "),
      /ask not what your country can do for you/,
      "JFK transcript must contain the expected English phrase",
    );
    assert(
      song.lyrics.some((segment) => segment.words.length > 0),
      "Transcript must contain word timings",
    );
    assert(
      song.lyrics.every((segment) => segment.end_ms > segment.start_ms),
      "Transcript segment timings must be valid",
    );
    const result = {
      ok: true,
      platform,
      arch,
      archive,
      archiveSha256: await hash(archive),
      payloadFiles: actual.length,
      verifiedManifestFiles: manifest.files.length,
      work,
      runtime,
      data,
      diagnostics: doctor,
      whisperVersion: (version.stdout + version.stderr).trim(),
      modelSha256,
      sampleUrl,
      sampleSha256: await hash(sample),
      songId: song.id,
      durationMs: song.duration_ms,
      analysisElapsedMs,
      threads: configured.threads,
      transcriptionThreadLimit: doctor.transcription_thread_limit ?? null,
      lyricSegments: song.lyrics.length,
      timedWords: song.lyrics.reduce(
        (total, segment) => total + segment.words.length,
        0,
      ),
      transcript,
    };
    await fs.writeFile(
      path.join(work, "result.json"),
      JSON.stringify(result, null, 2) + "\n",
    );
    return result;
  } catch (error) {
    await fs.writeFile(
      path.join(work, "failure.json"),
      JSON.stringify(
        { ok: false, archive, message: error.message, stack: error.stack },
        null,
        2,
      ) + "\n",
    );
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  if (process.argv.length > 2)
    throw new Error(
      "Public verification accepts no flags; build the public archive and core CLI first.",
    );
  console.log(JSON.stringify(await verifyPublic()));
}
