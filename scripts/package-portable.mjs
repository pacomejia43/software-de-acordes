import fs from "node:fs/promises";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const output = path.join(
  root,
  "release",
  `${process.platform}-${process.arch}`,
);
await fs.mkdir(output, { recursive: true });
const executable = path.join(
  root,
  "target/release",
  process.platform === "win32" ? "mis-acordes.exe" : "mis-acordes",
);
await fs.copyFile(
  executable,
  path.join(
    output,
    process.platform === "win32" ? "Mis Acordes.exe" : "mis-acordes",
  ),
);
await fs.cp(path.join(root, ".local/runtime"), path.join(output, "runtime"), {
  recursive: true,
});
if (!process.argv.includes("--without-model")) {
  const model = path.join(root, ".local/models/ggml-small.bin");
  await fs.access(model);
  await fs.mkdir(path.join(output, "models"), { recursive: true });
  await fs.copyFile(model, path.join(output, "models/ggml-small.bin"));
}
await fs.copyFile(path.join(root, "README.md"), path.join(output, "README.md"));
await fs.copyFile(
  path.join(root, "THIRD_PARTY.md"),
  path.join(output, "THIRD_PARTY.md"),
);
console.log(`Portable development build: ${output}`);
