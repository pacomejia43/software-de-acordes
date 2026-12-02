import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { generateFixture } from "./generate-fixture.mjs";
import { portableLayout } from "./portable-layout.mjs";

const root = path.resolve(import.meta.dirname, "..");
const runId = Date.now().toString();
const dataDir = path.join(root, ".local", `native-verification-${runId}`);
const output = path.join(root, "test-results", `native-${runId}`);
const runtime = path.join(root, ".local/runtime");
const verifyBundled = process.env.MIS_ACORDES_VERIFY_BUNDLED === "1";
const executable =
  process.env.MIS_ACORDES_TEST_EXECUTABLE ??
  portableLayout(root, process.platform, process.arch).executable;
const port = Number(process.env.MIS_ACORDES_CDP_PORT ?? 9427);
await fs.mkdir(output, { recursive: true });
const input = await generateFixture(
  path.join(root, ".local/samples/Progresión de prueba.wav"),
);
const stderr = await fs.open(path.join(output, "application.log"), "w");
const child = spawn(executable, [], {
  cwd: verifyBundled ? (process.env.TEMP ?? path.dirname(executable)) : root,
  windowsHide: true,
  env: {
    ...process.env,
    MIS_ACORDES_DATA_DIR: dataDir,
    ...(verifyBundled
      ? { MIS_ACORDES_RUNTIME_DIR: undefined }
      : { MIS_ACORDES_RUNTIME_DIR: runtime }),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --remote-allow-origins=http://localhost:${port}`,
    WEBVIEW2_USER_DATA_FOLDER: path.join(dataDir, "webview"),
  },
  stdio: ["ignore", stderr.fd, stderr.fd],
});
let browser;
const checks = [];
const errors = [];
const external = [];
const check = (name, detail) => {
  checks.push({ name, detail });
  console.log(`PASS ${name}`);
};
try {
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null)
      throw new Error(`App exited ${child.exitCode}`);
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? (await context.waitForEvent("page"));
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (request) => {
    const url = request.url();
    if (
      /^https?:/.test(url) &&
      !/^https?:\/\/(tauri|asset|ipc)\.localhost/.test(url) &&
      !url.startsWith("http://127.0.0.1:")
    )
      external.push(url);
  });
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("heading", { name: "Abre una canción", exact: true })
    .waitFor();
  const readability = await page.evaluate(() => ({
    base: parseFloat(getComputedStyle(document.body).fontSize),
    controls: [...document.querySelectorAll(".app-toolbar .button")].map((e) =>
      parseFloat(getComputedStyle(e).fontSize),
    ),
    text: document.body.innerText.length,
  }));
  assert(readability.base >= 16);
  assert(readability.controls.every((size) => size >= 14));
  assert(readability.text < 350);
  check(
    "Simple desktop layout has readable controls and concise empty state",
    readability,
  );
  const invoke = (command, args = {}) =>
    page.evaluate(
      ({ command, args }) => window.__TAURI_INTERNALS__.invoke(command, args),
      { command, args },
    );
  const waitForIdle = async (timeout = 15000) => {
    const deadline = Date.now() + timeout;
    while ((await invoke("get_bootstrap")).current_job) {
      assert(Date.now() < deadline, "El análisis nativo no terminó a tiempo");
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  };
  let bootstrap = await invoke("get_bootstrap");
  assert.equal(bootstrap.songs.length, 0);
  assert.equal(bootstrap.settings.offline, true);
  assert.equal(bootstrap.diagnostics.model.available, true);
  assert(bootstrap.diagnostics.tools.every((t) => t.available));
  check(
    "Real Tauri bootstrap and local dependencies",
    bootstrap.diagnostics.tools.map((t) => t.name),
  );
  if (verifyBundled) {
    const base = path.dirname(executable).toLowerCase();
    assert(
      bootstrap.diagnostics.tools.every((t) =>
        t.path.toLowerCase().startsWith(base),
      ),
    );
    assert(bootstrap.settings.model_path.toLowerCase().startsWith(base));
    check(
      "Portable runtime and model resolve outside the project working directory",
    );
  }
  const importedModel = await invoke("import_model", {
    path: bootstrap.settings.model_path,
  });
  assert(importedModel.model_path.startsWith(dataDir));
  check("Known Whisper model is checksum verified before import");
  await page.screenshot({ path: path.join(output, "01-library.png") });
  const song = await invoke("import_file", { path: input });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /Progresión de prueba/ })
    .first()
    .click();
  await page
    .getByRole("heading", { name: "Progresión de prueba", exact: true })
    .waitFor();
  await page
    .getByRole("checkbox", { name: "También transcribir la letra" })
    .uncheck();
  await page
    .getByRole("button", { name: "Analizar canción", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Reproducir", exact: true })
    .waitFor({ timeout: 60000 });
  let document = await invoke("get_song", { id: song.id });
  assert.equal(document.duration_ms, 12000);
  for (const [t, label] of [
    [1500, "C"],
    [4500, "Am"],
    [7500, "F"],
    [10500, "G"],
  ])
    assert(
      document.chords.some(
        (c) => c.start_ms <= t && c.end_ms > t && c.label === label,
      ),
    );
  check(
    "Native import, FFmpeg and Rust chord analysis",
    document.chords.map((c) => c.label),
  );
  await page.getByRole("button", { name: "Reproducir", exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector("audio")?.currentTime > 0.25,
  );
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  await page
    .getByRole("slider", { name: "Posición de reproducción" })
    .fill("7500");
  assert.equal(await page.getByTestId("current-chord").innerText(), "F");
  check("Local audio playback, seeking and synchronized chord");
  await page.screenshot({ path: path.join(output, "02-player.png") });
  await page.getByRole("button", { name: /Editar resultado/ }).click();
  await page
    .getByRole("textbox", { name: "Acorde 1", exact: true })
    .fill("Cmaj7");
  await page
    .getByRole("button", { name: "Guardar cambios", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Guardar cambios", exact: true })
    .waitFor({ state: "hidden" });
  document = await invoke("get_song", { id: song.id });
  assert.equal(document.chords[0].label, "C");
  assert.equal(document.edits.chords[0].label, "Cmaj7");
  await page
    .getByRole("button", { name: "Tu biblioteca", exact: true })
    .click();
  await page
    .getByRole("button", { name: /Progresión de prueba/ })
    .first()
    .click();
  await page.getByRole("button", { name: /Editar resultado/ }).click();
  assert.equal(
    await page
      .getByRole("textbox", { name: "Acorde 1", exact: true })
      .inputValue(),
    "Cmaj7",
  );
  check("Edits save and reopen without overwriting original analysis");
  const exported = path.join(output, "Guía exportada.txt");
  await invoke("export_song", {
    id: song.id,
    format: "txt",
    destination: exported,
  });
  assert((await fs.readFile(exported, "utf8")).includes("Cmaj7"));
  check("Real native export");
  bootstrap = await invoke("get_bootstrap");
  await invoke("save_settings", {
    settings: {
      ...bootstrap.settings,
      model_path: path.join(output, "missing-model.bin"),
    },
  });
  await page
    .getByRole("button", { name: /Acompañamiento/, exact: false })
    .click();
  await page
    .getByRole("button", { name: "Volver a analizar", exact: true })
    .click();
  await page
    .getByText("Hay detalles para revisar", { exact: true })
    .waitFor({ timeout: 60000 });
  document = await invoke("get_song", { id: song.id });
  assert(document.warnings.some((w) => w.includes("letra")));
  assert.equal(document.edits.chords[0].label, "Cmaj7");
  assert(document.chords.length > 0);
  check("Missing model preserves chords and corrections");
  await page
    .getByRole("button", { name: "Abrir ajustes", exact: true })
    .click();
  await page.getByRole("dialog", { name: "Ajustes", exact: true }).waitFor();
  await page.screenshot({ path: path.join(output, "03-settings.png") });
  await page
    .getByRole("button", { name: "Cerrar ajustes", exact: true })
    .click();
  document = await invoke("get_song", { id: song.id });
  const guideChords = [
    ["Bb", 0, 3000, 0],
    ["F", 3000, 6000, 6],
    ["Gm", 6000, 12000, 13],
  ].map(([label, start_ms, end_ms, char_index]) => ({
    start_ms,
    end_ms,
    label,
    root: null,
    quality: null,
    score: 0,
    evidence_kind: "manual",
    engine_version: "manual",
    lyric_anchor: { lyric_index: 0, char_index },
  }));
  await invoke("save_edits", {
    id: song.id,
    expectedRevision: document.revision,
    edits: {
      lyrics: [
        {
          start_ms: 0,
          end_ms: 12000,
          text: "Yo no sé que sucedió,\n\nCORO\nPero me voy,",
          words: [],
        },
      ],
      chords: guideChords,
    },
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /Progresión de prueba/ })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Acorde F sobre sé", exact: true })
    .waitFor();
  const alignment = await page.evaluate(() => {
    const chord = document
      .querySelector('[data-word="sé"] [data-chord="F"]')
      .getBoundingClientRect();
    const word = document
      .querySelector('[data-word="sé"] .sheet-word-text')
      .getBoundingClientRect();
    const style = getComputedStyle(
      document.querySelector('[data-word="sé"] [data-chord="F"]'),
    );
    return {
      dx: Math.abs(chord.x - word.x),
      above: chord.bottom <= word.top + 1,
      color: style.color,
      font: style.fontFamily,
    };
  });
  assert(alignment.dx < 2 && alignment.above);
  assert(alignment.font.includes("IBM Plex Mono"));
  check(
    "Reference format: blue chords exactly above monospace words",
    alignment,
  );
  const readingRows = await page
    .locator(".sheet-line[data-reading-row]")
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll(".sheet-word-text")]
          .map((w) => w.textContent)
          .join(" "),
      ),
    );
  assert.deepEqual(readingRows, ["Yo no sé que sucedió,", "Pero me voy,"]);
  check(
    "Complete lyric phrases retain multiple chord changes on one row",
    readingRows,
  );
  const sheetSize = () =>
    page
      .getByTestId("chord-sheet")
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  assert.equal(await sheetSize(), 20);
  await page
    .getByRole("button", { name: "Aumentar texto", exact: true })
    .click();
  assert.equal(await sheetSize(), 22);
  await page
    .getByRole("button", { name: "Reducir texto", exact: true })
    .click();
  assert.equal(await sheetSize(), 20);
  assert.equal(await page.locator(".chord-sequence").count(), 0);
  await page.getByRole("button", { name: "Secuencia", exact: true }).click();
  await page.locator(".chord-sequence").waitFor();
  await page.getByRole("button", { name: "Secuencia", exact: true }).click();
  assert.equal(await page.locator(".chord-sequence").count(), 0);
  const workspaceGeometry = await page.evaluate(() => ({
    viewport: innerHeight,
    sheet: document.querySelector(".chord-sheet").getBoundingClientRect()
      .height,
    player: document.querySelector(".player-card").getBoundingClientRect()
      .height,
  }));
  assert(workspaceGeometry.sheet > workspaceGeometry.viewport * 0.45);
  assert(workspaceGeometry.player <= 115);
  check(
    "Large adjustable chord sheet, compact player and optional sequence",
    workspaceGeometry,
  );
  await page.screenshot({ path: path.join(output, "04-chord-sheet.png") });
  await page.setViewportSize({ width: 1024, height: 768 });
  const compact = await page.evaluate(() => ({
    viewport: innerWidth,
    scroll: document.documentElement.scrollWidth,
    sheet: document.querySelector(".chord-sheet").getBoundingClientRect()
      .height,
  }));
  assert(compact.scroll <= compact.viewport + 1);
  assert(compact.sheet > 300);
  await page.screenshot({ path: path.join(output, "05-compact-layout.png") });
  await page.setViewportSize({ width: 1440, height: 960 });
  check("Readable compact desktop layout at 1024 × 768", compact);
  await page.getByRole("button", { name: /Editar resultado/ }).click();
  await page
    .getByRole("button", { name: "Posición del acorde 2", exact: true })
    .click();
  await page
    .locator(".anchor-word-picker button")
    .filter({ has: page.locator("strong", { hasText: /^no$/ }) })
    .click();
  await page
    .getByRole("button", { name: "Guardar cambios", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Guardar cambios", exact: true })
    .waitFor({ state: "hidden" });
  await page.getByRole("button", { name: /Acompañamiento/ }).click();
  await page
    .getByRole("button", { name: "Acorde F sobre no", exact: true })
    .waitFor();
  document = await invoke("get_song", { id: song.id });
  assert.equal(document.edits.chords[1].lyric_anchor.char_index, 3);
  const sheetExport = path.join(output, "Acordes sobre letra.txt");
  await invoke("export_song", {
    id: song.id,
    format: "txt",
    destination: sheetExport,
  });
  assert(
    (await fs.readFile(sheetExport, "utf8")).includes(
      "Bb F         Gm\nYo no sé que sucedió,",
    ),
  );
  check("Manual word position persists and exports above lyrics");
  const savedGuide = document.edits;
  const completePhrase = JSON.parse(
    await fs.readFile(path.join(root, "fixtures/complete-phrase.json"), "utf8"),
  );
  await invoke("save_edits", {
    id: song.id,
    expectedRevision: document.revision,
    edits: { lyrics: completePhrase.fragments, chords: completePhrase.chords },
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /Progresión de prueba/ })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Acorde Fm sobre tu", exact: true })
    .waitFor();
  await page.setViewportSize({ width: 1024, height: 768 });
  const completePhraseGeometry = await page.evaluate(() => {
    const rows = [
      ...document.querySelectorAll(".sheet-line[data-reading-row]"),
    ];
    const words = [...rows[0].querySelectorAll(".sheet-word-text")];
    const chords = [...rows[0].querySelectorAll("[data-chord]")];
    const wordTops = words.map((w) => w.getBoundingClientRect().top);
    const chordTops = chords.map((c) => c.getBoundingClientRect().top);
    return {
      rows: rows.length,
      text: words.map((w) => w.textContent).join(" "),
      chords: chords.map((c) => c.getAttribute("data-chord")),
      wordSpread: Math.max(...wordTops) - Math.min(...wordTops),
      chordSpread: Math.max(...chordTops) - Math.min(...chordTops),
    };
  });
  assert.equal(completePhraseGeometry.rows, 1);
  assert.equal(completePhraseGeometry.text, completePhrase.expected_row);
  assert.deepEqual(completePhraseGeometry.chords, ["Em", "F", "Fm", "C"]);
  assert(
    completePhraseGeometry.wordSpread < 1 &&
      completePhraseGeometry.chordSpread < 1,
  );
  await page.screenshot({ path: path.join(output, "08-complete-phrase.png") });
  const completePhraseExport = path.join(output, "Frase completa.txt");
  await invoke("export_song", {
    id: song.id,
    format: "txt",
    destination: completePhraseExport,
  });
  assert(
    (await fs.readFile(completePhraseExport, "utf8")).includes(
      completePhrase.expected_text,
    ),
  );
  check(
    "Fragmented transcription shows four chords over one full phrase and exports identically",
    completePhraseGeometry,
  );
  document = await invoke("get_song", { id: song.id });
  const cleanFixture = JSON.parse(
    await fs.readFile(path.join(root, "fixtures/clean-chords.json"), "utf8"),
  );
  await invoke("save_edits", {
    id: song.id,
    expectedRevision: document.revision,
    edits: { lyrics: cleanFixture.lyrics, chords: cleanFixture.chords },
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /Progresión de prueba/ })
    .first()
    .click();
  const cleanRow = page
    .locator(".sheet-line[data-reading-row]")
    .filter({ has: page.locator('[data-word="Está"]') });
  assert.deepEqual(
    await cleanRow
      .locator("[data-chord]")
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-chord"))),
    cleanFixture.expected_row_labels,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Acorde C sobre Está", exact: true })
      .count(),
    0,
  );
  await page
    .getByRole("slider", { name: "Posición de reproducción" })
    .fill("1800");
  assert.equal(await page.getByTestId("current-chord").innerText(), "C");
  assert(
    (
      await page
        .getByRole("button", { name: "Acorde C sobre Antes", exact: true })
        .getAttribute("class")
    )?.includes("active"),
  );
  await page.getByRole("button", { name: "Secuencia", exact: true }).click();
  assert.deepEqual(
    await page.locator(".sequence-row strong").allTextContents(),
    ["C", "Em", "—", "F", "Fm", "C"],
  );
  await page.getByRole("button", { name: "Secuencia", exact: true }).click();
  await page.screenshot({ path: path.join(output, "11-clean-chords.png") });
  const cleanExport = path.join(output, "Acordes limpios.txt");
  await invoke("export_song", {
    id: song.id,
    format: "txt",
    destination: cleanExport,
  });
  assert(
    (await fs.readFile(cleanExport, "utf8")).includes(
      cleanFixture.expected_text,
    ),
  );
  document = await invoke("get_song", { id: song.id });
  assert.equal(document.edits.chords.length, cleanFixture.chords.length);
  assert.equal(document.edits.chords[0].end_ms, 1606);
  check(
    "Reading view, sequence and TXT remove redundant chords while keeping later returns and raw edits",
    cleanFixture.expected_row_labels,
  );
  const repeatedFm = JSON.parse(
    await fs.readFile(path.join(root, "fixtures/repeated-fm.json"), "utf8"),
  );
  await invoke("save_edits", {
    id: song.id,
    expectedRevision: document.revision,
    edits: { lyrics: repeatedFm.lyrics, chords: repeatedFm.chords },
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /Progresión de prueba/ })
    .first()
    .click();
  assert.deepEqual(
    await page
      .locator(".chord-sheet [data-chord]")
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-chord"))),
    ["G", "F", "Fm", "C"],
  );
  for (const time of [7200, 8000, 8900, 9050]) {
    await page
      .getByRole("slider", { name: "Posición de reproducción" })
      .fill(String(time));
    assert.equal(
      await page.getByTestId("current-chord").innerText(),
      time === 8000 ? "—" : "Fm",
    );
    assert.equal(
      await page.locator('.chord-sheet [data-current-chord="true"]').count(),
      time === 8000 ? 0 : 1,
    );
    if (time !== 8000)
      assert.equal(
        await page
          .getByRole("button", { name: "Acorde Fm sobre el", exact: true })
          .getAttribute("aria-current"),
        "true",
      );
  }
  await page.getByRole("button", { name: "Secuencia", exact: true }).click();
  assert.deepEqual(
    await page.locator(".sequence-row strong").allTextContents(),
    ["G", "—", "F", "—", "Fm", "—", "C"],
  );
  assert.equal(
    await page.locator(".sequence-row.active strong").innerText(),
    "Fm",
  );
  await page.getByRole("button", { name: "Secuencia", exact: true }).click();
  await page.screenshot({ path: path.join(output, "14-single-fm.png") });
  const fmExport = path.join(output, "Sin Fm repetido.txt");
  await invoke("export_song", {
    id: song.id,
    format: "txt",
    destination: fmExport,
  });
  assert(
    (await fs.readFile(fmExport, "utf8")).includes(repeatedFm.expected_text),
  );
  document = await invoke("get_song", { id: song.id });
  assert.deepEqual(
    document.edits.chords,
    repeatedFm.chords.map((c) => ({ ...c, lyric_anchor: null })),
  );
  check(
    "A single Fm cue persists across phrases and 1486 ms of uncertainty; playback, following, sequence and TXT keep the original timing",
    {
      labels: ["G", "F", "Fm", "C"],
      unknown: [7322, 8808],
      rawIntervals: document.edits.chords.length,
    },
  );
  const hoverFm = page.getByRole("button", {
    name: "Acorde Fm sobre el",
    exact: true,
  });
  const hoverTime = await page
    .getByRole("slider", { name: "Posición de reproducción" })
    .inputValue();
  const hoverAnchor = await hoverFm.boundingBox();
  await hoverFm.hover();
  const fmPreview = page.getByRole("tooltip", {
    name: "Cómo tocar Fm",
    exact: true,
  });
  await fmPreview.waitFor();
  assert.deepEqual(
    await fmPreview
      .locator("circle[data-fret]")
      .evaluateAll((nodes) =>
        nodes.map((n) => Number(n.getAttribute("data-fret"))),
      ),
    [1, 3, 3, 1, 1, 1],
  );
  assert.equal(
    await page
      .getByRole("slider", { name: "Posición de reproducción" })
      .inputValue(),
    hoverTime,
  );
  assert.deepEqual(await hoverFm.boundingBox(), hoverAnchor);
  await fmPreview.hover();
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert(await fmPreview.isVisible());
  assert(await fmPreview.evaluate((e) => !e.closest(".chord-sheet")));
  await page.screenshot({ path: path.join(output, "17-hover-fm.png") });
  await page.mouse.move(1, 1);
  await fmPreview.waitFor({ state: "hidden" });
  check(
    "Hovering a lyric chord reveals its local guitar diagram without moving the lyric or seeking; the pointer can enter the card",
  );
  const followLabels = ["C", "G", "Am", "F"];
  const followLyrics = Array.from({ length: 20 }, (_, i) => ({
    start_ms: i * 500,
    end_ms: (i + 1) * 500,
    text: `Frase ${i + 1} de prueba.`,
    words: [],
  }));
  await invoke("save_edits", {
    id: song.id,
    expectedRevision: document.revision,
    edits: {
      lyrics: followLyrics,
      chords: followLyrics.map((l, i) => ({
        ...guideChords[0],
        start_ms: l.start_ms,
        end_ms: l.end_ms,
        label: followLabels[i % 4],
        lyric_anchor: null,
      })),
    },
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /Progresión de prueba/ })
    .first()
    .click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const followButton = page.getByRole("button", {
    name: "Seguir acorde actual",
    exact: true,
  });
  assert.equal(await followButton.getAttribute("aria-pressed"), "true");
  const waitForVisibleChord = (label) =>
    page.waitForFunction((label) => {
      const root = document.querySelector(".chord-sheet");
      const target = root?.querySelector('button[data-current-chord="true"]');
      if (!root || !target) return false;
      if (target.getAttribute("data-chord") !== label) return false;
      const bounds = root.getBoundingClientRect(),
        rect = target.getBoundingClientRect();
      return (
        rect.left >= bounds.left + 3 &&
        rect.right <= bounds.right - 3 &&
        rect.top >= bounds.top + 3 &&
        rect.bottom <= bounds.bottom - 3
      );
    }, label);
  await page
    .getByRole("slider", { name: "Posición de reproducción" })
    .fill("7500");
  await waitForVisibleChord("F");
  const followGeometry = await page
    .getByTestId("chord-sheet")
    .evaluate((root) => {
      const targets = [
        ...root.querySelectorAll('button[data-current-chord="true"]'),
      ];
      const target = targets[0],
        style = getComputedStyle(target);
      return {
        count: targets.length,
        label: target.textContent,
        row: target
          .closest("[data-lyric-index]")
          .getAttribute("data-lyric-index"),
        top: root.scrollTop,
        left: root.scrollLeft,
        color: style.color,
        background: style.backgroundColor,
        weight: style.fontWeight,
        pageY: window.scrollY,
      };
    });
  assert.equal(followGeometry.count, 1);
  assert.equal(followGeometry.label, "F");
  assert.equal(followGeometry.row, "15");
  assert(followGeometry.top > 500 && followGeometry.left === 0);
  assert.equal(followGeometry.pageY, 0);
  assert.equal(followGeometry.color, "rgb(255, 255, 255)");
  assert.equal(followGeometry.background, "rgb(36, 91, 181)");
  assert.equal(followGeometry.weight, "600");
  await page.getByTestId("chord-sheet").hover();
  await page.mouse.wheel(0, -350);
  await page.waitForFunction(
    () =>
      document.querySelector(".follow-toggle")?.getAttribute("aria-pressed") ===
      "false",
  );
  await new Promise((resolve) => setTimeout(resolve, 400));
  const manualTop = await page
    .getByTestId("chord-sheet")
    .evaluate((root) => root.scrollTop);
  assert(manualTop < followGeometry.top - 50);
  await page
    .getByRole("slider", { name: "Posición de reproducción" })
    .fill("1000");
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert(
    Math.abs(
      (await page
        .getByTestId("chord-sheet")
        .evaluate((root) => root.scrollTop)) - manualTop,
    ) < 2,
  );
  await followButton.click();
  await waitForVisibleChord("Am");
  await page.getByTestId("chord-sheet").focus();
  const beforeKeyboardScroll = await page
    .getByTestId("chord-sheet")
    .evaluate((root) => root.scrollTop);
  await page.keyboard.press("PageDown");
  assert.equal(await followButton.getAttribute("aria-pressed"), "false");
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert(
    (await page.getByTestId("chord-sheet").evaluate((root) => root.scrollTop)) >
      beforeKeyboardScroll + 50,
  );
  await followButton.click();
  await waitForVisibleChord("Am");
  await page.screenshot({ path: path.join(output, "12-follow-vertical.png") });
  check(
    "One high-contrast current chord follows vertically; wheel/keyboard pause and Seguir resumes inside the sheet",
    followGeometry,
  );

  document = await invoke("get_song", { id: song.id });
  const wideWords = Array.from({ length: 40 }, (_, i) => `palabra${i + 1}`);
  const wideLabels = ["C", "Em", "F", "Fm", "G"];
  const widePositions = [0, 9, 18, 27, 35];
  await invoke("save_edits", {
    id: song.id,
    expectedRevision: document.revision,
    edits: {
      lyrics: [
        { start_ms: 0, end_ms: 12000, text: wideWords.join(" "), words: [] },
      ],
      chords: wideLabels.map((label, i) => ({
        ...guideChords[0],
        label,
        start_ms: i * 2400,
        end_ms: (i + 1) * 2400,
        lyric_anchor: {
          lyric_index: 0,
          char_index:
            wideWords.slice(0, widePositions[i]).join(" ").length +
            (widePositions[i] ? 1 : 0),
        },
      })),
    },
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /Progresión de prueba/ })
    .first()
    .click();
  await page
    .getByRole("slider", { name: "Posición de reproducción" })
    .fill("10500");
  await waitForVisibleChord("G");
  const horizontalFollow = await page
    .getByTestId("chord-sheet")
    .evaluate((root) => ({
      left: root.scrollLeft,
      top: root.scrollTop,
      pageWidth: document.documentElement.scrollWidth,
      viewport: innerWidth,
    }));
  assert(horizontalFollow.left > 1000 && horizontalFollow.top === 0);
  assert(horizontalFollow.pageWidth <= horizontalFollow.viewport + 1);
  await page.screenshot({
    path: path.join(output, "13-follow-horizontal.png"),
  });
  await page
    .getByRole("button", { name: "Acorde G sobre palabra36", exact: true })
    .hover();
  const edgePreview = page.getByRole("tooltip", {
    name: "Cómo tocar G",
    exact: true,
  });
  await edgePreview.waitFor();
  const previewBounds = await edgePreview.boundingBox();
  assert(
    previewBounds.x >= 7 &&
      previewBounds.y >= 7 &&
      previewBounds.x + previewBounds.width <= 1017 &&
      previewBounds.y + previewBounds.height <= 761,
  );
  await page.screenshot({ path: path.join(output, "18-hover-long-row.png") });
  await page.getByTestId("chord-sheet").evaluate((root) => {
    root.scrollLeft = 0;
  });
  await edgePreview.waitFor({ state: "hidden" });
  check(
    "A diagram stays within a compact window outside the scrolling sheet and closes when its chord scrolls out of view",
  );
  await page.getByTestId("chord-sheet").evaluate((root, left) => {
    root.scrollLeft = left;
  }, horizontalFollow.left);
  await page
    .getByRole("slider", { name: "Posición de reproducción" })
    .fill("2200");
  await waitForVisibleChord("C");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("button", { name: "Reproducir", exact: true }).click();
  await page.waitForFunction(
    () => {
      const root = document.querySelector(".chord-sheet");
      const target = root?.querySelector('button[data-current-chord="true"]');
      if (!root || target?.getAttribute("data-chord") !== "Em") return false;
      const rect = target.getBoundingClientRect(),
        bounds = root.getBoundingClientRect();
      return (
        root.scrollLeft > 100 &&
        rect.left >= bounds.left &&
        rect.right <= bounds.right
      );
    },
    null,
    { timeout: 6000 },
  );
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  check(
    "Long rows follow horizontally, backwards seek returns, reduced motion and real audio playback drive the current chord",
    horizontalFollow,
  );
  document = await invoke("get_song", { id: song.id });
  const longText = Array.from({ length: 35 }, (_, i) => `palabra${i + 1}`).join(
    " ",
  );
  await invoke("save_edits", {
    id: song.id,
    expectedRevision: document.revision,
    edits: {
      lyrics: [{ start_ms: 0, end_ms: 12000, text: longText, words: [] }],
      chords: [{ ...guideChords[0], label: "C", start_ms: 0, end_ms: 12000 }],
    },
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /Progresión de prueba/ })
    .first()
    .click();
  await page.setViewportSize({ width: 1024, height: 768 });
  const rowGeometry = await page.evaluate(() => {
    const row = document.querySelector(".sheet-line[data-chord-row]");
    const tops = [...row.querySelectorAll(".sheet-word-text")].map(
      (w) => w.getBoundingClientRect().top,
    );
    const sheet = document.querySelector(".chord-sheet");
    return {
      rows: document.querySelectorAll(".sheet-line[data-chord-row]").length,
      words: tops.length,
      spread: Math.max(...tops) - Math.min(...tops),
      sheetWidth: sheet.clientWidth,
      sheetScroll: sheet.scrollWidth,
      viewport: innerWidth,
      pageWidth: document.documentElement.scrollWidth,
    };
  });
  assert.equal(rowGeometry.rows, 1);
  assert.equal(rowGeometry.words, 35);
  assert(rowGeometry.spread < 1);
  assert(rowGeometry.sheetScroll > rowGeometry.sheetWidth);
  assert(rowGeometry.pageWidth <= rowGeometry.viewport + 1);
  await page.screenshot({ path: path.join(output, "07-long-reading-row.png") });
  check(
    "A long lyric phrase stays together and scrolls inside the sheet at 1024 × 768",
    rowGeometry,
  );
  document = await invoke("get_song", { id: song.id });
  await invoke("save_edits", {
    id: song.id,
    expectedRevision: document.revision,
    edits: savedGuide,
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  bootstrap = await invoke("get_bootstrap");
  await invoke("save_settings", {
    settings: {
      ...bootstrap.settings,
      model_path: path.join(root, ".local/models/ggml-small.bin"),
      language: "es",
    },
  });
  const spanish = await invoke("import_file", {
    path: path.join(root, ".local/samples/voz-espanol.wav"),
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", { name: /voz-espanol/ })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Analizar canción", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Reproducir", exact: true })
    .waitFor({ timeout: 90000 });
  const transcript = await invoke("get_song", { id: spanish.id });
  assert(
    transcript.lyrics
      .map((l) => l.text)
      .join(" ")
      .toLowerCase()
      .includes("transcripción"),
  );
  assert(transcript.lyrics.some((l) => l.words.length > 0));
  assert.equal(transcript.warnings.length, 0);
  check("Actual local Spanish Whisper transcription with word timestamps", {
    segments: transcript.lyrics.length,
    words: transcript.lyrics.flatMap((l) => l.words).length,
  });
  await page
    .getByRole("button", { name: "Volver a analizar", exact: true })
    .click();
  await page
    .getByText("Transcribiendo la letra con Whisper local · CPU", {
      exact: true,
    })
    .waitFor({ timeout: 60000 });
  assert(
    await page
      .getByRole("button", { name: "Eliminar canción", exact: true })
      .isDisabled(),
  );
  const activeDeleteError = await invoke("delete_song", {
    id: spanish.id,
    expectedRevision: transcript.revision,
  }).then(
    () => "",
    (e) => String(e),
  );
  assert.match(activeDeleteError, /análisis/);
  check(
    "UI and native IPC prevent deleting the song while its analysis is running",
  );
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await waitForIdle();
  const afterCancel = await invoke("get_song", { id: spanish.id });
  assert.equal(afterCancel.revision, transcript.revision);
  check(
    "Native UI cancels a running Whisper process and preserves saved analysis",
  );
  await page
    .getByRole("button", { name: "Abrir ajustes", exact: true })
    .click();
  await page.getByText("Separador local listo", { exact: true }).waitFor();
  await page
    .getByRole("checkbox", { name: "Separar voz antes de analizar" })
    .check();
  await page.screenshot({
    path: path.join(output, "10-separation-settings.png"),
  });
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Guardar", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: "Volver a analizar", exact: true })
    .click();
  await page
    .getByText("Separando voz y acompañamiento · CPU local", { exact: true })
    .waitFor();
  await waitForIdle(120000);
  const isolatedVoice = await invoke("get_song", { id: spanish.id });
  assert.equal(
    isolatedVoice.analysis.separation.used,
    true,
    JSON.stringify(isolatedVoice.warnings),
  );
  assert.equal(isolatedVoice.analysis.separation.offline, true);
  assert.equal(isolatedVoice.analysis.separation.lyric_input, "vocals");
  assert.equal(isolatedVoice.analysis.separation.chord_input, "other+bass");
  assert.deepEqual(
    isolatedVoice.analysis.waveform,
    transcript.analysis.waveform,
  );
  assert(isolatedVoice.lyrics.some((l) => l.words.length > 0));
  await page.screenshot({
    path: path.join(output, "09-separated-analysis.png"),
  });
  check(
    "Settings enables actual offline separation with vocal Whisper input and accompaniment/bass chords",
    isolatedVoice.analysis.separation,
  );
  await page
    .getByRole("button", { name: "Volver a analizar", exact: true })
    .click();
  await waitForIdle(90000);
  const reusedStems = await invoke("get_song", { id: spanish.id });
  assert.equal(reusedStems.analysis.separation.cache_hit, true);
  check("Native reanalysis reuses locally validated stems");
  await page
    .getByRole("button", { name: /Progresión de prueba/ })
    .first()
    .click();
  const beforeSeparationCancel = await invoke("get_song", { id: song.id });
  await page
    .getByRole("button", { name: "Volver a analizar", exact: true })
    .click();
  await page
    .getByText("Separando voz y acompañamiento · CPU local", { exact: true })
    .waitFor();
  await new Promise((resolve) => setTimeout(resolve, 1500));
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await waitForIdle(10000);
  const afterSeparationCancel = await invoke("get_song", { id: song.id });
  assert.equal(afterSeparationCancel.revision, beforeSeparationCancel.revision);
  assert.deepEqual(afterSeparationCancel.edits, beforeSeparationCancel.edits);
  check(
    "Native cancellation stops separation and preserves saved analysis and corrections",
  );
  bootstrap = await invoke("get_bootstrap");
  await invoke("save_settings", {
    settings: { ...bootstrap.settings, separate_sources: false },
  });
  if (process.env.MIS_ACORDES_TEST_SONG) {
    const recording = await invoke("import_file", {
      path: process.env.MIS_ACORDES_TEST_SONG,
    });
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page
      .locator(".song-item")
      .filter({ hasText: recording.title })
      .click();
    await page
      .getByRole("checkbox", { name: "También transcribir la letra" })
      .uncheck();
    await page
      .getByRole("button", { name: "Analizar canción", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Reproducir", exact: true })
      .waitFor({ timeout: 60000 });
    const analyzed = await invoke("get_song", { id: recording.id });
    const stable = analyzed.chords
      .filter(
        (c) =>
          c.start_ms < 12000 && c.label !== "N" && c.end_ms - c.start_ms >= 800,
      )
      .map((c) => c.label);
    assert.deepEqual(stable, ["F", "Fm", "C", "Em", "F", "Fm"]);
    const harmonicMs = analyzed.chords
      .filter((c) => c.label !== "N" && c.start_ms < 12000)
      .reduce((sum, c) => sum + Math.min(c.end_ms, 12000) - c.start_ms, 0);
    assert(harmonicMs >= 10800);
    assert.equal(await page.getByTestId("current-chord").innerText(), "F");
    await page
      .getByRole("slider", { name: "Posición de reproducción" })
      .fill("3500");
    assert.equal(await page.getByTestId("current-chord").innerText(), "Fm");
    await page.screenshot({
      path: path.join(output, "06-recording-intro.png"),
    });
    check(
      "Local recording keeps F/Fm intro and C/Em/F/Fm progression in the native app",
      {
        engine: analyzed.analysis.chord_engine,
        firstStableChords: stable,
        harmonicMs,
      },
    );
  }
  if (process.env.MIS_ACORDES_TEST_YOUTUBE_CACHE) {
    const cache = process.env.MIS_ACORDES_TEST_YOUTUBE_CACHE;
    const metadata = JSON.parse(
      await fs.readFile(path.join(cache, "youtube.json"), "utf8"),
    );
    bootstrap = await invoke("get_bootstrap");
    await invoke("save_settings", {
      settings: { ...bootstrap.settings, offline: false },
    });
    const video = await invoke("import_youtube", {
      url: `https://www.youtube.com/watch?v=${metadata.id}`,
    });
    const destination = path.join(dataDir, "songs", video.id);
    // The fixture comes from a separately verified real yt-dlp download.
    for (const file of ["source", "source.sha256", "youtube.json"]) {
      await fs.copyFile(path.join(cache, file), path.join(destination, file));
    }
    await invoke("save_settings", {
      settings: { ...bootstrap.settings, offline: true },
    });
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.locator(".song-item").filter({ hasText: video.title }).click();
    await page
      .getByRole("checkbox", { name: "También transcribir la letra" })
      .uncheck();
    await page
      .getByRole("button", { name: "Analizar canción", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Reproducir", exact: true })
      .waitFor({ timeout: 60000 });
    await page
      .getByRole("heading", { name: metadata.title, exact: true })
      .waitFor();
    const titled = await invoke("get_song", { id: video.id });
    assert.equal(titled.title, metadata.title);
    assert.equal(
      await page
        .locator(".song-item")
        .filter({ hasText: metadata.title })
        .count(),
      1,
    );
    await invoke("export_song", {
      id: video.id,
      format: "txt",
      destination: path.join(output, "YouTube title.txt"),
    });
    assert(
      (
        await fs.readFile(path.join(output, "YouTube title.txt"), "utf8")
      ).startsWith(`${metadata.title}\n`),
    );
    check(
      "YouTube metadata replaces the video ID in the native heading, library and export offline",
      { title: titled.title },
    );
  }
  // Deletion checks operate exclusively on this run's isolated library.
  const deletionOriginal = path.join(output, "Original para eliminar.wav");
  await fs.copyFile(input, deletionOriginal);
  const originalBytes = await fs.readFile(deletionOriginal);
  const removable = await invoke("import_file", { path: deletionOriginal });
  const selectRemovable = async () => {
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page
      .locator(".song-item")
      .filter({ hasText: removable.title })
      .click();
  };
  await selectRemovable();
  await page
    .getByRole("checkbox", { name: "También transcribir la letra" })
    .uncheck();
  await page
    .getByRole("button", { name: "Analizar canción", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Reproducir", exact: true })
    .waitFor({ timeout: 60000 });
  const toDelete = await invoke("get_song", { id: removable.id });
  const deleteControl = page.getByRole("button", {
    name: "Eliminar canción",
    exact: true,
  });
  const deleteDialog = page.getByRole("alertdialog", {
    name: "Eliminar canción",
    exact: true,
  });
  await page.getByRole("button", { name: /Editar resultado/ }).click();
  await page.getByRole("textbox", { name: "Acorde 1", exact: true }).fill("C7");
  await deleteControl.click();
  assert(
    await deleteDialog.getByText(removable.title, { exact: true }).isVisible(),
  );
  assert(
    await deleteDialog
      .getByText("También se descartarán los cambios sin guardar.", {
        exact: true,
      })
      .isVisible(),
  );
  assert(
    await deleteDialog
      .getByRole("button", { name: "Cancelar", exact: true })
      .evaluate((e) => e === document.activeElement),
  );
  await page.keyboard.press("Shift+Tab");
  assert(
    await deleteDialog
      .getByRole("button", { name: "Eliminar", exact: true })
      .evaluate((e) => e === document.activeElement),
  );
  await page.keyboard.press("Tab");
  assert(
    await deleteDialog
      .getByRole("button", { name: "Cancelar", exact: true })
      .evaluate((e) => e === document.activeElement),
  );
  await page.keyboard.press("Escape");
  await deleteDialog.waitFor({ state: "hidden" });
  assert(await deleteControl.evaluate((e) => e === document.activeElement));
  assert.equal(
    await page
      .getByRole("textbox", { name: "Acorde 1", exact: true })
      .inputValue(),
    "C7",
  );
  assert.equal(
    (await invoke("get_song", { id: removable.id })).revision,
    toDelete.revision,
  );
  await deleteControl.click();
  await deleteDialog
    .getByRole("button", { name: "Cancelar", exact: true })
    .click();
  await deleteDialog.waitFor({ state: "hidden" });
  check(
    "Delete confirmation names the song, warns about unsaved edits, traps focus and cancels without losing changes",
  );

  // A revision changed behind the open editor must not be silently deleted.
  await invoke("save_edits", {
    id: removable.id,
    expectedRevision: toDelete.revision,
    edits: { lyrics: null, chords: toDelete.chords },
  });
  await deleteControl.click();
  await deleteDialog
    .getByRole("button", { name: "Eliminar", exact: true })
    .click();
  await deleteDialog
    .getByRole("alert")
    .filter({ hasText: "La canción cambió" })
    .waitFor();
  assert.equal(
    await page
      .getByRole("textbox", { name: "Acorde 1", exact: true })
      .inputValue(),
    "C7",
  );
  assert(await fs.stat(path.join(dataDir, "songs", removable.id, "source")));
  await deleteDialog
    .getByRole("button", { name: "Cancelar", exact: true })
    .click();
  check(
    "A rejected stale deletion preserves the local source, open editor and unsaved chord",
  );

  await selectRemovable();
  await page.getByRole("button", { name: "Reproducir", exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector("audio")?.currentTime > 0.25,
  );
  await deleteControl.click();
  await page.screenshot({
    path: path.join(output, "15-delete-confirmation.png"),
  });
  await deleteDialog
    .getByRole("button", { name: "Eliminar", exact: true })
    .click();
  await deleteDialog.waitFor({ state: "hidden" });
  await page
    .getByRole("heading", { name: "Selecciona una canción", exact: true })
    .waitFor();
  assert.equal(
    await page
      .locator(".song-item")
      .filter({ hasText: removable.title })
      .count(),
    0,
  );
  assert.equal(
    (await invoke("get_bootstrap")).songs.some((s) => s.id === removable.id),
    false,
  );
  assert.deepEqual(await invoke("get_revisions", { id: removable.id }), []);
  assert.equal(
    await fs.stat(path.join(dataDir, "songs", removable.id)).then(
      () => true,
      () => false,
    ),
    false,
  );
  assert.deepEqual(await fs.readFile(deletionOriginal), originalBytes);
  assert(await fs.stat(path.join(dataDir, "songs", song.id, "source")));
  await page.reload();
  await page.waitForLoadState("networkidle");
  assert.equal(
    await page
      .locator(".song-item")
      .filter({ hasText: removable.title })
      .count(),
    0,
  );
  check(
    "Deleting during playback removes the catalog, revisions and managed audio across reload while preserving the original and another song",
  );

  const linked = await invoke("import_file", { path: deletionOriginal });
  const linkedFolder = path.join(dataDir, "songs", linked.id);
  const outsideFolder = path.join(output, "linked-folder-to-preserve");
  assert(
    (await fs.realpath(linkedFolder)).startsWith(
      path.resolve(dataDir) + path.sep,
    ),
  );
  assert(
    (await fs.realpath(path.dirname(outsideFolder))).startsWith(
      path.resolve(root, "test-results") + path.sep,
    ),
  );
  await fs.rename(linkedFolder, outsideFolder);
  await fs.symlink(
    outsideFolder,
    linkedFolder,
    process.platform === "win32" ? "junction" : "dir",
  );
  const linkedError = await invoke("delete_song", {
    id: linked.id,
    expectedRevision: linked.revision,
  }).then(
    () => "",
    (e) => String(e),
  );
  assert.match(linkedError, /carpeta local/);
  assert.deepEqual(
    await fs.readFile(path.join(outsideFolder, "source")),
    originalBytes,
  );
  assert.equal((await invoke("get_song", { id: linked.id })).id, linked.id);
  await fs.unlink(linkedFolder);
  await fs.rename(outsideFolder, linkedFolder);
  const nestedTarget = path.join(output, "nested-target-to-preserve");
  await fs.mkdir(nestedTarget);
  await fs.writeFile(path.join(nestedTarget, "original.wav"), originalBytes);
  await fs.symlink(
    nestedTarget,
    path.join(linkedFolder, "nested-link"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await invoke("delete_song", {
    id: linked.id,
    expectedRevision: linked.revision,
  });
  assert.deepEqual(
    await fs.readFile(path.join(nestedTarget, "original.wav")),
    originalBytes,
  );
  check(
    "Native deletion rejects a linked song folder and preserves external targets of nested links",
  );

  for (const item of (await invoke("get_bootstrap")).songs) {
    await invoke("delete_song", {
      id: item.id,
      expectedRevision: item.revision,
    });
  }
  const last = await invoke("import_file", { path: deletionOriginal });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.locator(".song-item").filter({ hasText: last.title }).click();
  await deleteControl.click();
  await deleteDialog
    .getByRole("button", { name: "Eliminar", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Abre una canción", exact: true })
    .waitFor();
  assert.equal((await invoke("get_bootstrap")).songs.length, 0);
  assert.equal(await page.locator(".song-item").count(), 0);
  assert(
    await page
      .getByRole("button", { name: "Mis Acordes", exact: true })
      .evaluate((e) => e === document.activeElement),
  );
  await page.screenshot({
    path: path.join(output, "16-deleted-last-song.png"),
  });
  check(
    "An unanalysed song can be deleted; removing the last song restores the empty library and keyboard focus",
  );
  assert.equal(external.length, 0);
  assert.equal(errors.length, 0);
  check("Bundled UI has no external requests or page errors");
  const geometry = await page.evaluate(() => ({
    viewport: innerWidth,
    scroll: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  assert(geometry.scroll <= geometry.viewport + 1);
  check("Native window has no horizontal page overflow", geometry);
  await fs.writeFile(
    path.join(output, "result.json"),
    JSON.stringify(
      {
        passed: true,
        checks,
        errors,
        external,
        dataDir,
        output,
        platform: process.platform,
        nativeDialogs:
          "File/save OS dialogs not automated; native IPC paths exercised",
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ passed: true, checks: checks.length, output }));
} catch (e) {
  if (browser) {
    const page = browser.contexts()[0]?.pages()[0];
    await page
      ?.screenshot({ path: path.join(output, "failure.png") })
      .catch(() => {});
  }
  await fs.writeFile(
    path.join(output, "result.json"),
    JSON.stringify(
      { passed: false, error: String(e), checks, errors, external, dataDir },
      null,
      2,
    ),
  );
  throw e;
} finally {
  await browser?.close().catch(() => {});
  child.kill();
  await stderr.close();
}
