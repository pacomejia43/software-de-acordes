// Publication is a separate allowlisted export of the one canonical desktop release.
import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { portableLayout } from "./portable-layout.mjs";

const platforms = new Set(["win32", "linux", "darwin"]);
const architectures = new Set(["x64", "arm64"]);
const licenseNames = [
  "whisper.cpp-MIT.txt",
  "OpenAI-Whisper-MIT.txt",
  "ibm-plex-mono-OFL.txt",
  "dm-sans-OFL.txt",
  "dm-serif-display-OFL.txt",
];

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(".." + path.sep) &&
    !path.isAbsolute(relative)
  );
}

// Reject links in every component; an allowlisted name must never import an
// external private file through a symlink or Windows junction.
async function checkedPath(
  root,
  target,
  { optional = false, directory = false } = {},
) {
  if (!inside(root, target))
    throw new Error(`Unsafe public package path: ${target}`);
  const parts = path.relative(root, target).split(path.sep);
  let current = root;
  for (let index = 0; index < parts.length; index++) {
    current = path.join(current, parts[index]);
    let stat;
    try {
      stat = await fs.lstat(current);
    } catch (error) {
      if (error.code === "ENOENT" && optional) return false;
      if (error.code === "ENOENT")
        throw new Error(`Missing required public package file: ${target}`);
      throw error;
    }
    if (stat.isSymbolicLink())
      throw new Error(
        `Symbolic link/junction is not permitted in a public package: ${current}`,
      );
    if (index < parts.length - 1 || directory) {
      if (!stat.isDirectory())
        throw new Error(`Expected public package directory: ${current}`);
    } else if (!stat.isFile() || stat.size === 0) {
      throw new Error(
        `Missing required nonempty regular public package file: ${current}`,
      );
    }
  }
  return true;
}

async function preparePublishDirectory(root) {
  let current = root;
  for (const name of [".local", "publish"]) {
    current = path.join(current, name);
    if (
      !(await checkedPath(root, current, { optional: true, directory: true }))
    )
      await fs.mkdir(current);
  }
  return current;
}

async function removeStaging(publish, staging) {
  const resolved = path.resolve(staging);
  if (
    !inside(publish, resolved) ||
    path.dirname(resolved) !== publish ||
    !path.basename(resolved).startsWith(".stage-")
  )
    throw new Error(`Refusing unsafe staging cleanup: ${resolved}`);
  if ((await fs.lstat(resolved)).isSymbolicLink())
    throw new Error("Refusing linked staging cleanup");
  await fs.rm(resolved, { recursive: true, force: true });
}

const crcTable = new Uint32Array(256).map((_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++)
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
async function digest(file) {
  const hash = createHash("sha256");
  let crc = 0xffffffff;
  let bytes = 0;
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk);
    bytes += chunk.length;
    for (const byte of chunk) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  }
  return { bytes, sha256: hash.digest("hex"), crc: (crc ^ 0xffffffff) >>> 0 };
}

// STORE ZIP keeps large model files streaming and avoids shell-specific ZIP
// dependencies. Classic ZIP limits are checked before writing; public assets
// are also subject to GitHub's smaller per-asset size limit.
async function writeZip(archive, staging, entries) {
  if (entries.length > 65535)
    throw new Error("Public ZIP contains too many files");
  const file = await fs.open(archive, "wx");
  let offset = 0;
  const central = [];
  async function append(buffer) {
    for (let written = 0; written < buffer.length;) {
      const result = await file.write(
        buffer,
        written,
        buffer.length - written,
        offset,
      );
      if (result.bytesWritten === 0)
        throw new Error("Failed to write public ZIP");
      written += result.bytesWritten;
      offset += result.bytesWritten;
    }
  }
  try {
    for (const entry of entries) {
      const name = Buffer.from(entry.name);
      if (
        entry.bytes >= 0xffffffff ||
        offset + entry.bytes + name.length + 30 >= 0xffffffff
      )
        throw new Error("Public ZIP exceeds supported archive size");
      const start = offset;
      const header = Buffer.alloc(30);
      header.writeUInt32LE(0x04034b50, 0);
      header.writeUInt16LE(20, 4);
      header.writeUInt16LE(0x800, 6);
      header.writeUInt16LE(33, 12); // 1980-01-01, deterministic DOS date.
      header.writeUInt32LE(entry.crc, 14);
      header.writeUInt32LE(entry.bytes, 18);
      header.writeUInt32LE(entry.bytes, 22);
      header.writeUInt16LE(name.length, 26);
      await append(header);
      await append(name);
      for await (const chunk of createReadStream(
        path.join(staging, entry.name),
      ))
        await append(chunk);
      const record = Buffer.alloc(46);
      record.writeUInt32LE(0x02014b50, 0);
      record.writeUInt16LE(0x314, 4);
      record.writeUInt16LE(20, 6);
      record.writeUInt16LE(0x800, 8);
      record.writeUInt16LE(33, 14);
      record.writeUInt32LE(entry.crc, 16);
      record.writeUInt32LE(entry.bytes, 20);
      record.writeUInt32LE(entry.bytes, 24);
      record.writeUInt16LE(name.length, 28);
      record.writeUInt32LE((0o100644 << 16) >>> 0, 38);
      record.writeUInt32LE(start, 42);
      central.push(record, name);
    }
    const centralStart = offset;
    for (const buffer of central) await append(buffer);
    const footer = Buffer.alloc(22);
    footer.writeUInt32LE(0x06054b50, 0);
    footer.writeUInt16LE(entries.length, 8);
    footer.writeUInt16LE(entries.length, 10);
    footer.writeUInt32LE(offset - centralStart, 12);
    footer.writeUInt32LE(centralStart, 16);
    await append(footer);
  } finally {
    await file.close();
  }
}

export async function packagePublic({
  root = path.resolve(import.meta.dirname, ".."),
  platform = process.platform,
  arch = process.arch,
} = {}) {
  if (!platforms.has(platform))
    throw new Error(`Unsupported public package platform: ${platform}`);
  if (!architectures.has(arch))
    throw new Error(`Unsupported public package architecture: ${arch}`);
  root = await fs.realpath(root);
  const source = portableLayout(root, platform, arch);
  const resourcesPrefix = path.relative(source.output, source.resources);
  const candidates = [];
  function add(relative, required = true) {
    candidates.push({ relative, required });
  }
  const resource = (file) => path.join(resourcesPrefix, file);
  for (const file of ["README.md", "THIRD_PARTY.md", "LICENSE"]) add(file);
  add(path.relative(source.output, source.executable));
  add(resource("models/ggml-small.bin"));
  const whisper =
    platform === "win32"
      ? "runtime/whisper/Release/whisper-cli.exe"
      : "runtime/whisper/bin/whisper-cli";
  add(resource(whisper));
  if (platform === "win32") {
    add(resource("runtime/whisper/Release/whisper.dll"));
    add(resource("runtime/whisper/Release/ggml.dll"));
    add(resource("runtime/whisper/Release/ggml-base.dll"));
    const directory = path.join(source.resources, "runtime/whisper/Release");
    await checkedPath(root, directory, { directory: true });
    const names = (await fs.readdir(directory)).sort();
    if (!names.some((name) => /^ggml-cpu(?:[-a-z0-9_]*)\.dll$/i.test(name)))
      throw new Error("Missing required Whisper CPU backend DLL");
    for (const name of names)
      if (
        /^ggml[-a-z0-9_]*\.dll$/i.test(name) &&
        !["ggml.dll", "ggml-base.dll"].includes(name.toLowerCase())
      )
        add(resource(path.join("runtime/whisper/Release", name)));
  }
  for (const name of licenseNames)
    add(
      resource(path.join("runtime/licenses", name)),
      ["whisper.cpp-MIT.txt", "OpenAI-Whisper-MIT.txt"].includes(name),
    );
  if (platform === "darwin") {
    add("Mis Acordes.app/Contents/Info.plist");
    add(resource("icon.icns"));
  }
  // Complete all required-file checks before creating staging or an archive.
  const included = [];
  for (const item of candidates)
    if (
      await checkedPath(root, path.join(source.output, item.relative), {
        optional: !item.required,
      })
    )
      included.push(item.relative);
  const publish = await preparePublishDirectory(root);
  const staging = await fs.mkdtemp(path.join(publish, ".stage-"));
  const label = `${platform}-${arch}`;
  const output = path.join(staging, label);
  const extension = platform === "win32" ? "zip" : "tar.gz";
  const archive = path.join(publish, `mis-acordes-${label}.${extension}`);
  const temporaryArchive = path.join(staging, `archive.${extension}`);
  try {
    const files = [];
    const entries = [];
    for (const relative of included.sort()) {
      const destination = path.join(output, relative);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.copyFile(path.join(source.output, relative), destination);
      const executable =
        relative === path.relative(source.output, source.executable) ||
        relative === resource(whisper);
      await fs.chmod(
        destination,
        platform !== "win32" && executable ? 0o755 : 0o644,
      );
      const { crc, ...metadata } = await digest(destination);
      const normalized = relative.replaceAll("\\", "/");
      files.push({ path: normalized, ...metadata });
      entries.push({ name: `${label}/${normalized}`, crc, ...metadata });
    }
    const manifest = path.join(output, resource("runtime/manifest.json"));
    await fs.writeFile(
      manifest,
      JSON.stringify(
        {
          platform,
          arch,
          requiredSystemTools: ["ffmpeg", "ffprobe"],
          optionalSystemTools: {
            youtube: ["yt-dlp", "deno"],
            separation: ["Demucs"],
          },
          files,
        },
        null,
        2,
      ) + "\n",
    );
    entries.push({
      name: `${label}/${path.relative(output, manifest).replaceAll("\\", "/")}`,
      ...(await digest(manifest)),
    });
    if (platform === "win32")
      await writeZip(temporaryArchive, staging, entries);
    else
      execFileSync("tar", ["-czf", temporaryArchive, "-C", staging, label], {
        windowsHide: true,
        stdio: "pipe",
      });
    await fs.rename(temporaryArchive, archive);
    return { archive, platform, arch, files: files.length + 1 };
  } finally {
    await removeStaging(publish, staging);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  if (process.argv.length > 2)
    throw new Error(
      "Public packaging accepts no flags; build the canonical desktop release first.",
    );
  console.log(JSON.stringify(await packagePublic()));
}
