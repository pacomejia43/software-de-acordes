import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { generateFixture } from "./generate-fixture.mjs";

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");
const output = path.join(root, "test-results", `separation-${Date.now()}`);
await fs.mkdir(output, { recursive: true });
const library = path.join(output, "library");
const runtime = path.join(root, ".local/runtime");
const cli = path.join(
  root,
  "target/debug",
  process.platform === "win32" ? "mis-acordes-cli.exe" : "mis-acordes-cli",
);
const invoke = async (...args) => {
  const result = await run(
    cli,
    ["--data-dir", library, "--runtime", runtime, ...args],
    { windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
  );
  return JSON.parse(result.stdout);
};
const synthetic = await generateFixture(path.join(output, "synthetic.wav"));
const cases = [
  {
    name: "synthetic-triads",
    input: synthetic,
    reference: ["C", "Am", "F", "G"],
  },
];
for (const [variable, name, duration] of [
  ["MIS_ACORDES_TEST_SONG", "recording-intro", 60],
  ["MIS_ACORDES_TEST_SECOND_SONG", "recording-vocals", 30],
]) {
  if (!process.env[variable]) continue;
  const input = path.join(output, `${name}.wav`);
  await run(
    path.join(runtime, process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"),
    [
      "-hide_banner",
      "-nostdin",
      "-v",
      "error",
      "-y",
      "-i",
      process.env[variable],
      "-t",
      String(duration),
      "-ac",
      "2",
      "-ar",
      "44100",
      input,
    ],
    { windowsHide: true },
  );
  cases.push({ name, input });
}
const evaluate = (song, test) => {
  const end = test.reference ? 12000 : Math.min(song.duration_ms, 12000);
  const stable = song.chords
    .filter(
      (c) =>
        c.start_ms < end && c.label !== "N" && c.end_ms - c.start_ms >= 800,
    )
    .map((c) => c.label);
  const identified = song.chords
    .filter((c) => c.label !== "N")
    .reduce((n, c) => n + c.end_ms - c.start_ms, 0);
  const value = {
    stableFirst12s: stable,
    identifiedMs: identified,
    durationMs: song.duration_ms,
    intervals: song.chords.length,
  };
  if (test.reference) {
    value.syntheticWeightedRecall =
      song.chords.reduce(
        (sum, c) =>
          sum +
          test.reference.reduce(
            (n, label, i) =>
              n +
              (c.label === label
                ? Math.max(
                    0,
                    Math.min(c.end_ms, (i + 1) * 3000) -
                      Math.max(c.start_ms, i * 3000),
                  )
                : 0),
            0,
          ),
        0,
      ) / 12000;
  } else if (test.name === "recording-intro") {
    value.userConfirmedOrder = ["F", "Fm", "C", "Em", "F", "Fm"];
    value.userConfirmedOrderMatches =
      JSON.stringify(stable) === JSON.stringify(value.userConfirmedOrder);
  }
  return value;
};
const results = [];
for (const test of cases) {
  console.log(`Comparando ${test.name}...`);
  await invoke("settings", "--separate", "false");
  let started = performance.now();
  const original = await invoke("analyze-file", test.input, "--no-lyrics");
  const originalSeconds = (performance.now() - started) / 1000;
  await invoke("settings", "--separate", "true");
  started = performance.now();
  const separated = await invoke("analyze-file", test.input, "--no-lyrics");
  const separatedSeconds = (performance.now() - started) / 1000;
  assert.equal(
    separated.analysis.separation.used,
    true,
    JSON.stringify(separated.warnings),
  );
  await invoke("settings", "--separate", "false");
  const instrumentalFile = path.join(
    library,
    "cache/separation",
    separated.analysis.separation.cache_key,
    "instrumental.wav",
  );
  started = performance.now();
  const instrumental = await invoke(
    "analyze-file",
    instrumentalFile,
    "--no-lyrics",
  );
  const instrumentalSeconds = (performance.now() - started) / 1000;
  const result = {
    name: test.name,
    original: { ...evaluate(original, test), seconds: originalSeconds },
    accompanimentBass: {
      ...evaluate(separated, test),
      seconds: separatedSeconds,
    },
    instrumental: {
      ...evaluate(instrumental, test),
      secondsAfterSeparation: instrumentalSeconds,
    },
    separation: separated.analysis.separation,
  };
  results.push(result);
  await fs.writeFile(
    path.join(output, `${test.name}-intervals.json`),
    JSON.stringify(
      {
        original: original.chords,
        accompanimentBass: separated.chords,
        instrumental: instrumental.chords,
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify(result));
  await fs.writeFile(
    path.join(output, "result.json"),
    JSON.stringify(
      {
        completed: true,
        note: "Only synthetic has full time annotation; recording-intro only has user-confirmed initial order. Coverage is not accuracy.",
        results,
        output,
      },
      null,
      2,
    ),
  );
}
console.log(JSON.stringify({ completed: true, cases: results.length, output }));
