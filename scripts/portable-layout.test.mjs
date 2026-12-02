import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { portableLayout } from "./portable-layout.mjs";
test("Windows has one stable release path and refuses feature variants", () => {
  const p = portableLayout("/project", "win32", "x64");
  assert(
    p.executable.endsWith(path.join("release", "win32-x64", "Mis Acordes.exe")),
  );
  assert.throws(() => portableLayout("/project", "win32", "x64", "ui-simple"));
  assert.throws(() =>
    portableLayout("/project", "win32", "x64", "../../escape"),
  );
});
test("macOS desktop bundle has executable and Resources inside the app", () => {
  const p = portableLayout("/project", "darwin", "arm64");
  assert(
    p.executable.endsWith(
      path.join("Mis Acordes.app", "Contents", "MacOS", "mis-acordes"),
    ),
  );
  assert(
    p.resources.endsWith(path.join("Mis Acordes.app", "Contents", "Resources")),
  );
  assert(p.archive.endsWith(".tar.gz"));
});
test("Linux artifact is archived so executable modes survive transfer", () => {
  const p = portableLayout("/project", "linux", "x64");
  assert(p.executable.endsWith("mis-acordes"));
  assert(p.archive.endsWith(".tar.gz"));
});
