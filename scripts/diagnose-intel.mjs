// Temporary, isolated diagnostic for the macOS Intel CPU smoke failure.
// Usage: node .local/intel-diagnostic.mjs [--alternative] [--skip-wrapper]
// --alternative builds a second helper without BLAS/Accelerate; it never
// replaces .local/runtime, the canonical release, or application source.
import fs from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pipeline, finished } from "node:stream/promises";
import { Readable } from "node:stream";
import assert from "node:assert/strict";

const exec = promisify(execFile);
const officialSample = "https://raw.githubusercontent.com/ggml-org/whisper.cpp/b5907/samples/jfk.wav";
const sampleHash = "59dfb9a4acb36fe2a2affc14bacbee2920ff435cb13cc314a08c13f66ba7860e";
const smallHash = "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b";
const tail = (text = "") => String(text).slice(-16000);
const exists = async (file) => fs.access(file).then(() => true, () => false);

async function sha(file) {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}

async function descendants(pid) {
  try {
    const { stdout } = await exec("ps", ["-axo", "pid=,ppid="], { windowsHide: true, timeout: 5000 });
    const pairs = stdout.trim().split("\n").map((line) => line.trim().split(/\s+/).map(Number));
    const found = new Set([pid]);
    for (let changed = true; changed;) {
      changed = false;
      for (const [child, parent] of pairs)
        if (found.has(parent) && !found.has(child)) { found.add(child); changed = true; }
    }
    return [...found].reverse();
  } catch { return [pid]; }
}

function signal(pid, value) {
  // Rust's run_tool creates a separate process group for Whisper. Address both
  // each recorded descendant's group and PID, then the wrapper group itself.
  try { process.kill(-pid, value); } catch {}
  try { process.kill(pid, value); } catch {}
}

export async function runLogged({ label, command, args, cwd, logs, timeoutMs }) {
  await fs.mkdir(logs, { recursive: true });
  const stdoutLog = path.join(logs, `${label}.stdout.log`);
  const stderrLog = path.join(logs, `${label}.stderr.log`);
  const out = createWriteStream(stdoutLog);
  const err = createWriteStream(stderrLog);
  const started = Date.now();
  let timedOut = false;
  let killedPids = [];
  let graceTimer;
  let cleanup = Promise.resolve();
  let pid;
  let child;
  process.stderr.write(`Diagnostic stage: ${label}\n`);
  const completion = new Promise((resolve) => {
    child = execFile(command, args, {
      cwd, windowsHide: true, detached: process.platform !== "win32",
      encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
    }, (error, stdout, stderr) => resolve({
      exitCode: error ? (typeof error.code === "number" ? error.code : null) : 0,
      signal: error?.signal ?? null,
      error: error ? { code: error.code ?? null, message: tail(error.message) } : null,
      stdout, stderr,
    }));
    pid = child.pid;
    child.stdout.pipe(out);
    child.stderr.pipe(err);
    // GitHub Actions displays stderr live; stdout remains one final JSON report.
    child.stdout.pipe(process.stderr, { end: false });
    child.stderr.pipe(process.stderr, { end: false });
  });
  const timer = setTimeout(() => {
    timedOut = true;
    cleanup = (async () => {
      if (!pid) return;
      if (process.platform === "win32") {
        killedPids = [pid];
        try { await exec("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, timeout: 5000 }); } catch {}
      } else {
        killedPids = await descendants(pid);
        for (const target of killedPids) signal(target, "SIGTERM");
        await new Promise((resolve) => {
          graceTimer = setTimeout(() => {
            for (const target of killedPids) signal(target, "SIGKILL");
            resolve();
          }, 1500);
        });
      }
    })();
  }, timeoutMs);
  const result = await completion;
  clearTimeout(timer);
  await cleanup;
  clearTimeout(graceTimer);
  await Promise.all([finished(out), finished(err)]);
  return {
    label, command, args, pid, timeoutMs, timedOut, killedPids,
    elapsedMs: Date.now() - started, ...result,
    stdout: tail(result.stdout), stderr: tail(result.stderr), stdoutLog, stderrLog,
  };
}

function exactArgs(model, audio, output, threads) {
  // Same argument order and options as crates/core/src/lyrics.rs::transcribe.
  return ["--model", model, "--file", audio, "--output-json-full", "--output-file", output,
    "--language", "en", "--threads", String(threads), "--no-gpu", "--max-len", "160", "--split-on-word", "--no-fallback"];
}

async function parsedTranscript(file, kind) {
  try {
    const value = JSON.parse(await fs.readFile(file, "utf8"));
    const segments = kind === "helper" ? value.transcription : value.lyrics;
    const transcript = segments.map((segment) => segment.text).join(" ").trim();
    const normalized = transcript.toLowerCase().replace(/[^a-z\s]/g, "").replace(/\s+/g, " ");
    return { transcript, expectedPhrase: normalized.includes("ask not what your country can do for you"), segments: segments.length };
  } catch (error) { return { expectedPhrase: false, parseError: error.message }; }
}

async function sample(root, work) {
  const local = path.join(root, ".local");
  const candidates = [path.join(local, "downloads/jfk.wav"), path.join(local, "samples/jfk.wav")];
  for (const name of (await fs.readdir(local)).filter((name) => /^public-verification-[a-zA-Z0-9-]+$/.test(name)).sort().reverse())
    candidates.push(path.join(local, name, "jfk.wav"));
  const destination = path.join(work, "jfk.wav");
  for (const file of candidates)
    if (await exists(file) && await sha(file) === sampleHash) { await fs.copyFile(file, destination); return { file: destination, source: file, downloaded: false }; }
  const response = await fetch(officialSample);
  assert(response.ok && response.body, `Official JFK download failed: ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(destination));
  assert.equal(await sha(destination), sampleHash, "Official JFK sample checksum mismatch");
  return { file: destination, source: officialSample, downloaded: true };
}

async function selectedCache(file) {
  if (!await exists(file)) return null;
  return (await fs.readFile(file, "utf8")).split("\n").filter((line) => /^(CMAKE_BUILD_TYPE|CMAKE_(C|CXX)_FLAGS_RELEASE|CMAKE_SYSTEM_PROCESSOR|GGML_(NATIVE|BLAS|BLAS_VENDOR|ACCELERATE|OPENMP|AVX|AVX2|F16C|FMA))[:=]/.test(line));
}

export async function diagnostic({ root = path.resolve(import.meta.dirname, ".."), alternative = false, wrapper = true, runId = String(Date.now()) } = {}) {
  root = await fs.realpath(root);
  assert(/^[a-zA-Z0-9-]+$/.test(runId), "Unsafe run identifier");
  const work = path.join(root, ".local", `intel-diagnostic-${runId}`);
  await fs.mkdir(work);
  const logs = path.join(work, "logs");
  const runtime = path.join(root, ".local/runtime");
  const model = path.join(root, ".local/models/ggml-small.bin");
  const whisper = path.join(runtime, process.platform === "win32" ? "whisper/Release/whisper-cli.exe" : "whisper/bin/whisper-cli");
  const cli = path.join(root, "target/debug", `mis-acordes-cli${process.platform === "win32" ? ".exe" : ""}`);
  const reportFile = path.join(work, "report.json");
  const report = {
    startedAt: new Date().toISOString(), root, work, platform: process.platform, arch: process.arch,
    cpu: os.cpus().map((cpu) => ({ model: cpu.model, speed: cpu.speed })), memoryBytes: os.totalmem(),
    originalRuntime: runtime, model, originalHelper: whisper, stages: [], comparisons: [],
  };
  async function save() { await fs.writeFile(reportFile, JSON.stringify(report, null, 2) + "\n"); }
  async function stage(label, command, args, timeoutMs, cwd = work) {
    const result = await runLogged({ label, command, args, cwd, logs, timeoutMs });
    report.stages.push(result); await save(); return result;
  }
  async function direct(label, helper, threads) {
    const dir = path.join(work, label); await fs.mkdir(dir);
    const output = path.join(dir, "lyrics");
    const result = await stage(label, helper, exactArgs(model, path.join(work, "speech.wav"), output, threads), 90000, dir);
    const parsed = await parsedTranscript(output + ".json", "helper");
    Object.assign(result, { threads, helperSha256: await sha(helper), ...parsed });
    await save(); return result;
  }
  async function compareWrapper(baseline, threads) {
    if (!wrapper || baseline.timedOut || baseline.exitCode !== 0 || !baseline.expectedPhrase) return;
    if (!await exists(cli)) { report.comparisons.push({ threads, skipped: "core CLI is not built" }); await save(); return; }
    const data = path.join(work, `wrapper-data-${threads}`);
    const base = ["--data-dir", data, "--runtime", runtime];
    const settings = await stage(`wrapper-settings-t${threads}`, cli, [...base, "settings", "--language", "en", "--threads", String(threads), "--model", model], 15000);
    if (settings.exitCode !== 0) return;
    const configured = JSON.parse(settings.stdout);
    assert.equal(await fs.realpath(configured.whisper_path), await fs.realpath(whisper), "Wrapper must use the same original helper");
    const result = await stage(`wrapper-analysis-t${threads}`, cli, [...base, "analyze-file", path.join(work, "speech.wav")], 120000);
    const parsed = await parsedTranscript(result.stdoutLog, "wrapper");
    report.comparisons.push({ threads, directElapsedMs: baseline.elapsedMs, wrapperElapsedMs: result.elapsedMs, wrapperTimedOut: result.timedOut, wrapperExitCode: result.exitCode, ...parsed });
    await save();
  }
  try {
    assert(await exists(whisper), "Prepared Whisper helper is required");
    assert.equal(await sha(model), smallHash, "Small model must match the pinned checksum");
    report.originalHelperSha256 = await sha(whisper);
    report.originalCmake = await selectedCache(path.join(root, ".local/downloads/whisper-source-b5907/build/CMakeCache.txt"));
    report.sample = await sample(root, work);
    const converted = await stage("prepare-pcm", "ffmpeg", ["-nostdin", "-y", "-i", report.sample.file, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", path.join(work, "speech.wav")], 30000);
    assert.equal(converted.exitCode, 0, "FFmpeg PCM conversion failed");
    await stage("original-version", whisper, ["--version"], 10000);
    const original = new Map();
    for (const threads of [2, 8]) original.set(threads, await direct(`original-t${threads}`, whisper, threads));
    for (const threads of [2, 8]) await compareWrapper(original.get(threads), threads);
    if (alternative) {
      assert(process.platform !== "win32", "Alternative source build is intended for macOS/Linux");
      const source = path.join(root, ".local/downloads/whisper-source-b5907");
      assert(await exists(path.join(source, "CMakeLists.txt")), "Prepared b5907 source cache is required; the diagnostic does not fetch source");
      const build = path.join(root, ".local/cpu-diagnostic-build");
      const configured = await stage("alternative-configure", "cmake", ["-S", source, "-B", build,
        "-DCMAKE_BUILD_TYPE=Release", "-DBUILD_SHARED_LIBS=OFF", "-DGGML_BACKEND_DL=OFF", "-DGGML_NATIVE=OFF",
        "-DGGML_METAL=OFF", "-DGGML_CUDA=OFF", "-DGGML_OPENMP=OFF", "-DGGML_BLAS=OFF", "-DGGML_ACCELERATE=OFF", "-DWHISPER_BUILD_TESTS=OFF"], 120000);
      assert.equal(configured.exitCode, 0, "Alternative CMake configure failed");
      const built = await stage("alternative-build", "cmake", ["--build", build, "--config", "Release", "--target", "whisper-cli", "-j", "3"], 600000);
      assert.equal(built.exitCode, 0, "Alternative helper build failed");
      report.alternativeCmake = await selectedCache(path.join(build, "CMakeCache.txt"));
      const helper = path.join(build, "bin/whisper-cli");
      await stage("alternative-version", helper, ["--version"], 10000);
      for (const threads of [2, 8]) await direct(`without-accelerate-t${threads}`, helper, threads);
    }
    assert.equal(await sha(whisper), report.originalHelperSha256, "Original runtime helper must stay unchanged");
    report.finishedAt = new Date().toISOString();
    report.completed = true;
    await save();
    return { reportFile, ...report };
  } catch (error) {
    report.completed = false; report.failure = { message: error.message, stack: error.stack };
    await save(); throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const flags = new Set(process.argv.slice(2));
  for (const flag of flags) assert(["--alternative", "--skip-wrapper"].includes(flag), `Unknown option: ${flag}`);
  console.log(JSON.stringify(await diagnostic({ alternative: flags.has("--alternative"), wrapper: !flags.has("--skip-wrapper") })));
}
