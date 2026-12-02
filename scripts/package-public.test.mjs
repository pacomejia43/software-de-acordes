import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { packagePublic } from "./package-public.mjs";

async function write(root, name, text = name) {
  const file = path.join(root, name);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
}

async function fixture(t, platform = "win32") {
  const temporaryRoot = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(temporaryRoot, "mis-acordes-public-"));
  t.after(async () => {
    const resolved = path.resolve(root);
    assert(resolved.startsWith(temporaryRoot + path.sep));
    assert(path.basename(resolved).startsWith("mis-acordes-public-"));
    await fs.rm(resolved, { recursive: true, force: true });
  });
  const output = path.join(root, "release", `${platform}-x64`);
  const resources =
    platform === "darwin"
      ? path.join(output, "Mis Acordes.app/Contents/Resources")
      : output;
  const executable =
    platform === "win32"
      ? "Mis Acordes.exe"
      : platform === "darwin"
        ? "Mis Acordes.app/Contents/MacOS/mis-acordes"
        : "mis-acordes";
  const whisper =
    platform === "win32"
      ? "runtime/whisper/Release/whisper-cli.exe"
      : "runtime/whisper/bin/whisper-cli";
  for (const file of ["README.md", "THIRD_PARTY.md", "LICENSE", executable])
    await write(output, file);
  for (const file of [
    whisper,
    "models/ggml-small.bin",
    "runtime/licenses/whisper.cpp-MIT.txt",
    "runtime/licenses/OpenAI-Whisper-MIT.txt",
    "runtime/licenses/ibm-plex-mono-OFL.txt",
  ])
    await write(resources, file);
  if (platform === "win32") {
    for (const file of [
      "whisper.dll",
      "ggml.dll",
      "ggml-base.dll",
      "ggml-cpu-x64.dll",
    ])
      await write(resources, `runtime/whisper/Release/${file}`);
  } else {
    await fs.chmod(path.join(output, executable), 0o755);
    await fs.chmod(path.join(resources, whisper), 0o755);
  }
  if (platform === "darwin") {
    await write(
      output,
      "Mis Acordes.app/Contents/Info.plist",
      "<plist>public fixture</plist>",
    );
    await write(resources, "icon.icns");
  }
  // These sentinels catch a recursive runtime, app-bundle, or release copy.
  for (const file of [
    "runtime/ffmpeg.exe",
    "runtime/ffprobe",
    "runtime/yt-dlp.exe",
    "runtime/deno",
    "runtime/separator/manifest.json",
    "runtime/separator/models/weights.th",
    "runtime/whisper/Release/SDL2.dll",
    "runtime/whisper/Release/whisper-server.exe",
    "runtime/licenses/FFmpeg-GPLv3.txt",
    "runtime/licenses/SOURCES.txt",
    "runtime/manifest.json",
    "models/catalog.json",
    "songs/private.wav",
    "library.sqlite",
    ".env",
    "temp/private.log",
    "runtime/.secret",
  ])
    await write(resources, file, "PRIVATE SENTINEL");
  await write(output, "private.txt", "PRIVATE SENTINEL");
  return { root, output, resources, executable, whisper };
}

function extract(archive, destination) {
  const options = { windowsHide: true, stdio: "pipe" };
  if (archive.endsWith(".zip") && process.platform !== "win32")
    execFileSync("unzip", ["-q", archive, "-d", destination], options);
  else execFileSync("tar", ["-xf", archive, "-C", destination], options);
}

async function filesUnder(root, relative = "") {
  const files = [];
  for (const entry of await fs.readdir(path.join(root, relative), {
    withFileTypes: true,
  })) {
    const name = path.posix.join(relative, entry.name);
    if (entry.isDirectory()) files.push(...(await filesUnder(root, name)));
    else files.push(name);
  }
  return files.sort();
}

for (const platform of ["win32", "linux", "darwin"]) {
  test(`${platform} public archive preserves the app, resources, and only permitted files`, async (t) => {
    const input = await fixture(t, platform);
    const before = await filesUnder(input.output);
    const result = await packagePublic({
      root: input.root,
      platform,
      arch: "x64",
    });
    assert.equal(
      result.archive,
      path.join(
        input.root,
        ".local/publish",
        `mis-acordes-${platform}-x64.${platform === "win32" ? "zip" : "tar.gz"}`,
      ),
    );
    const extraction = path.join(input.root, "extracted");
    await fs.mkdir(extraction);
    extract(result.archive, extraction);
    assert.deepEqual(await fs.readdir(extraction), [`${platform}-x64`]);
    const output = path.join(extraction, `${platform}-x64`);
    const resources =
      platform === "darwin"
        ? path.join(output, "Mis Acordes.app/Contents/Resources")
        : output;
    assert.equal(
      await fs.readFile(path.join(output, input.executable), "utf8"),
      input.executable,
    );
    assert.equal(
      await fs.readFile(path.join(resources, input.whisper), "utf8"),
      input.whisper,
    );
    assert.equal(
      await fs.readFile(path.join(resources, "models/ggml-small.bin"), "utf8"),
      "models/ggml-small.bin",
    );
    const manifest = JSON.parse(
      await fs.readFile(path.join(resources, "runtime/manifest.json"), "utf8"),
    );
    assert.equal(manifest.platform, platform);
    assert.equal(manifest.arch, "x64");
    assert.deepEqual(manifest.requiredSystemTools, ["ffmpeg", "ffprobe"]);
    assert.deepEqual(manifest.optionalSystemTools, {
      youtube: ["yt-dlp", "deno"],
      separation: ["Demucs"],
    });
    const extractedFiles = await filesUnder(output);
    const manifestPath = path
      .relative(output, path.join(resources, "runtime/manifest.json"))
      .replaceAll("\\", "/");
    assert.deepEqual(
      manifest.files.map((f) => f.path).sort(),
      extractedFiles.filter((f) => f !== manifestPath),
    );
    for (const item of manifest.files) {
      const data = await fs.readFile(path.join(output, item.path));
      assert.equal(item.bytes, data.length);
      assert.equal(
        item.sha256,
        createHash("sha256").update(data).digest("hex"),
      );
      assert(!data.includes(Buffer.from("PRIVATE SENTINEL")), item.path);
    }
    if (platform === "win32") {
      for (const file of [
        "whisper.dll",
        "ggml.dll",
        "ggml-base.dll",
        "ggml-cpu-x64.dll",
      ])
        assert(extractedFiles.includes(`runtime/whisper/Release/${file}`));
    }
    if (platform === "darwin") {
      assert.equal(
        await fs.readFile(
          path.join(output, "Mis Acordes.app/Contents/Info.plist"),
          "utf8",
        ),
        "<plist>public fixture</plist>",
      );
      assert(
        extractedFiles.includes("Mis Acordes.app/Contents/Resources/icon.icns"),
      );
    }
    if (platform !== "win32" && process.platform !== "win32") {
      assert((await fs.stat(path.join(output, input.executable))).mode & 0o111);
      assert((await fs.stat(path.join(resources, input.whisper))).mode & 0o111);
    }
    assert.deepEqual(
      await filesUnder(input.output),
      before,
      "canonical release stays untouched",
    );
    assert.equal(
      await fs.readFile(
        path.join(input.resources, "runtime/manifest.json"),
        "utf8",
      ),
      "PRIVATE SENTINEL",
    );
    assert.deepEqual(
      await fs.readdir(path.join(input.root, ".local/publish")),
      [path.basename(result.archive)],
    );
  });
}

for (const missing of [
  "models/ggml-small.bin",
  "runtime/whisper/Release/whisper-cli.exe",
  "runtime/whisper/Release/whisper.dll",
  "runtime/whisper/Release/ggml.dll",
  "runtime/whisper/Release/ggml-base.dll",
  "runtime/whisper/Release/ggml-cpu-x64.dll",
  "runtime/licenses/OpenAI-Whisper-MIT.txt",
]) {
  test(`missing ${missing} fails before any public archive is created`, async (t) => {
    const input = await fixture(t);
    await fs.unlink(path.join(input.resources, missing));
    await assert.rejects(
      packagePublic({ root: input.root, platform: "win32", arch: "x64" }),
      /missing|required|falta|obligatorio/i,
    );
    await assert.rejects(fs.access(path.join(input.root, ".local/publish")));
    assert.equal(
      await fs.readFile(path.join(input.output, "Mis Acordes.exe"), "utf8"),
      "Mis Acordes.exe",
    );
  });
}

test("platform and architecture cannot escape the public output directory", async (t) => {
  const input = await fixture(t);
  for (const values of [
    { platform: "../outside", arch: "x64" },
    { platform: "win32", arch: "../../outside" },
  ])
    await assert.rejects(
      packagePublic({ root: input.root, ...values }),
      /platform|architecture|plataforma|arquitectura/i,
    );
  await assert.rejects(fs.access(path.join(input.root, ".local")));
});

test("a junction at the public output is rejected without touching its target", async (t) => {
  const input = await fixture(t);
  const outside = path.join(input.root, "outside");
  await write(outside, "keep.txt", "KEEP");
  await fs.mkdir(path.join(input.root, ".local"));
  const link = path.join(input.root, ".local/publish");
  await fs.symlink(
    outside,
    link,
    process.platform === "win32" ? "junction" : "dir",
  );
  await assert.rejects(
    packagePublic({ root: input.root, platform: "win32", arch: "x64" }),
    /symbolic|junction|enlace/i,
  );
  assert.deepEqual(await fs.readdir(outside), ["keep.txt"]);
});
