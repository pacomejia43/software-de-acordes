import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { generateFixture } from "./generate-fixture.mjs";
import { portableLayout } from "./portable-layout.mjs";

const root = path.resolve(import.meta.dirname, "..");
const runId = Date.now().toString();
const output = path.join(root, "test-results", `chord-bank-${runId}`);
const dataDir = path.join(root, ".local", `chord-bank-${runId}`);
const executable =
  process.env.MIS_ACORDES_TEST_EXECUTABLE ??
  portableLayout(root, process.platform, process.arch).executable;
const port = Number(process.env.MIS_ACORDES_CDP_PORT ?? 9431);
await fs.mkdir(output, { recursive: true });
const log = await fs.open(path.join(output, "application.log"), "w");
const child = spawn(executable, [], {
  cwd: path.dirname(executable),
  windowsHide: true,
  env: {
    ...process.env,
    MIS_ACORDES_DATA_DIR: dataDir,
    MIS_ACORDES_RUNTIME_DIR:
      process.env.MIS_ACORDES_VERIFY_BUNDLED === "1"
        ? undefined
        : path.join(root, ".local/runtime"),
    WEBVIEW2_USER_DATA_FOLDER: path.join(dataDir, "webview"),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --remote-allow-origins=http://localhost:${port}`,
  },
  stdio: ["ignore", log.fd, log.fd],
});
const checks = [],
  errors = [],
  external = [];
const check = (name, detail) => {
  checks.push({ name, detail });
  console.log(`PASS ${name}`);
};
let browser, page;
try {
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null)
      throw new Error(`App exited ${child.exitCode}`);
    try {
      if ((await fetch(`http://127.0.0.1:${port}/json/version`)).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0];
  page = context.pages()[0] ?? (await context.waitForEvent("page"));
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("request", (request) => {
    if (
      /^https?:/.test(request.url()) &&
      !/^https?:\/\/(tauri|asset|ipc)\.localhost/.test(request.url()) &&
      !request.url().startsWith("http://127.0.0.1:")
    )
      external.push(request.url());
  });
  await page
    .getByRole("heading", { name: "Abre una canción", exact: true })
    .waitFor();
  const openBank = page.getByRole("button", { name: "Acordes", exact: true });
  await openBank.click();
  const dialog = page.getByRole("dialog", { name: "Banco de acordes" });
  await dialog.waitFor();
  assert.equal(await dialog.locator(".chord-bank-item").count(), 60);
  assert.equal(
    await page
      .getByRole("textbox", { name: "Buscar acorde" })
      .evaluate((el) => el === document.activeElement),
    true,
  );
  check("Banco local disponible sin canciones; 60 acordes y foco inicial");
  await page.screenshot({ path: path.join(output, "01-bank.png") });
  const search = dialog.getByRole("textbox", { name: "Buscar acorde" });
  for (const [query, heading] of [
    ["Fm", "Fa menor"],
    ["Sol♯ menor", "La bemol menor"],
    ["Sib", "Si bemol mayor"],
    ["Re bemol menor", "Do sostenido menor"],
    ["Sol bemol", "Fa sostenido mayor"],
    ["La sostenido", "Si bemol mayor"],
    ["CM7", "Do séptima mayor"],
    ["Cm7", "Do séptima menor"],
  ]) {
    await search.fill(query);
    await dialog.getByRole("heading", { name: heading, exact: true }).waitFor();
    assert.equal(await dialog.locator(".chord-bank-item").count(), 1);
  }
  check("Búsqueda por cifrado, español, bemoles, Unicode y distinción M7/m7");
  await search.fill("C");
  await dialog.getByRole("button", { name: "Posición siguiente" }).click();
  assert.equal(
    await dialog.locator(".chord-position-caption").innerText(),
    "Posición 2 de 3",
  );
  await dialog.getByRole("button", { name: "Posición siguiente" }).click();
  assert.equal(
    await dialog.locator(".diagram-fret").last().textContent(),
    "8fr",
  );
  await search.fill("Em");
  assert.equal(
    await dialog.locator(".chord-position-caption").innerText(),
    "Posición 1 de 2",
  );
  check(
    "Variantes, número del traste y reinicio de posición al cambiar búsqueda",
  );
  await search.fill("C/E");
  assert.equal(await dialog.locator(".chord-diagram").count(), 0);
  assert.match(await dialog.innerText(), /Sin diagrama para esta búsqueda/);
  await search.fill("");
  await dialog
    .getByRole("combobox", { name: "Tipo de acorde" })
    .selectOption("minor");
  assert.equal(await dialog.locator(".chord-bank-item").count(), 12);
  check("Símbolos no admitidos sin digitación inventada y filtro por tipo");
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    assert(
      await dialog.evaluate((el) => el.contains(document.activeElement)),
      JSON.stringify({
        tab: i,
        active: await page.evaluate(() => ({
          tag: document.activeElement?.tagName,
          label: document.activeElement?.getAttribute("aria-label"),
        })),
      }),
    );
  }
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert(await openBank.evaluate((el) => el === document.activeElement));
  check("Foco contenido en el diálogo; Escape restaura el control original");
  const invoke = (command, args = {}) =>
    page.evaluate(
      ({ command, args }) => window.__TAURI_INTERNALS__.invoke(command, args),
      { command, args },
    );
  const input = await generateFixture(
    path.join(dataDir, "Banco de prueba.wav"),
  );
  const song = await invoke("import_file", { path: input });
  await invoke("start_analysis", { id: song.id, withLyrics: false });
  let document;
  for (let i = 0; i < 300; i++) {
    document = await invoke("get_song", { id: song.id });
    if (
      document.audio_path &&
      document.chords.length &&
      document.duration_ms > 0
    )
      break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.equal(
    document.duration_ms,
    12000,
    "El análisis de la fuente debe terminar antes de guardar correcciones",
  );
  const labels = ["F", "Fm", "C", "Em", "G", "Dm", "Cmaj7", "C/E", "Bb", "A#"];
  await invoke("save_edits", {
    id: song.id,
    expectedRevision: document.revision,
    edits: {
      chords: labels.map((label, i) => ({
        label,
        start_ms: i * 1200,
        end_ms: (i + 1) * 1200,
        root: null,
        quality: null,
        score: 1,
        evidence_kind: "manual",
        engine_version: "manual",
      })),
      lyrics: [
        {
          start_ms: 0,
          end_ms: 12000,
          text: "Así se toca una canción con guitarra y acordes para cantar juntos",
          words: [],
        },
      ],
    },
  });
  await page.reload();
  await page
    .getByRole("button", { name: /Banco de prueba/ })
    .first()
    .click();
  await page.locator(".song-chord-diagrams summary").click();
  await page
    .getByRole("button", { name: "Cómo tocar Fm", exact: true })
    .waitFor();
  assert.equal(await page.locator(".song-diagram-button").count(), 9);
  assert.equal(
    await page
      .locator(".song-diagram-button")
      .filter({ hasText: "Sin diagrama" })
      .count(),
    1,
  );
  await page
    .getByRole("button", { name: "Cómo tocar Fm", exact: true })
    .click();
  await dialog
    .getByRole("heading", { name: "Fa menor", exact: true })
    .waitFor();
  const fmFrets = await dialog
    .locator(".chord-bank-detail circle")
    .evaluateAll((els) =>
      els.map((el) => Number(el.getAttribute("data-fret"))),
    );
  assert.deepEqual(fmFrets, [1, 3, 3, 1, 1, 1]);
  await page.screenshot({ path: path.join(output, "02-fm.png") });
  await page.keyboard.press("Escape");
  await page
    .getByRole("slider", { name: "Posición de reproducción" })
    .fill("1500");
  assert.equal(
    await page
      .locator(".song-diagram-button.active")
      .getAttribute("aria-label"),
    "Cómo tocar Fm",
  );
  await page
    .getByRole("button", { name: "Ver diagrama del acorde actual" })
    .click();
  await dialog
    .getByRole("heading", { name: "Fa menor", exact: true })
    .waitFor();
  await page.keyboard.press("Escape");
  check(
    "Canción: correcciones manuales, aliases únicos, acorde actual y apertura de su ficha",
  );
  await page.screenshot({ path: path.join(output, "03-song.png") });
  await page.setViewportSize({ width: 1024, height: 768 });
  const geometry = await page.evaluate(() => ({
    viewport: innerWidth,
    scroll: document.documentElement.scrollWidth,
    sheet: document.querySelector(".chord-sheet").getBoundingClientRect()
      .height,
  }));
  assert(geometry.scroll <= geometry.viewport + 1);
  assert(geometry.sheet >= 100);
  await page.screenshot({ path: path.join(output, "04-compact-song.png") });
  await page.locator(".song-chord-diagrams summary").click();
  assert(
    !(await page
      .getByRole("button", { name: "Cómo tocar Fm", exact: true })
      .isVisible()),
  );
  await openBank.click();
  const bounds = await dialog.boundingBox();
  assert(
    bounds.x >= 0 &&
      bounds.y >= 0 &&
      bounds.x + bounds.width <= 1025 &&
      bounds.y + bounds.height <= 769,
  );
  await page.screenshot({ path: path.join(output, "05-compact-bank.png") });
  check(
    "1024×768: letra visible, fila plegable y diálogo dentro de la ventana",
    geometry,
  );
  await page.keyboard.press("Escape");
  const hoverBefore = await invoke("get_song", { id: song.id });
  const fmNote = page.locator('.chord-sheet button[data-chord="Fm"]');
  await fmNote.focus();
  const preview = page.getByRole("tooltip");
  await page
    .getByRole("tooltip", { name: "Cómo tocar Fm", exact: true })
    .waitFor();
  assert.equal(
    await fmNote.getAttribute("aria-describedby"),
    await preview.getAttribute("id"),
  );
  assert(await fmNote.evaluate((e) => e === document.activeElement));
  await page.keyboard.press("Escape");
  await preview.waitFor({ state: "hidden" });
  assert(await fmNote.evaluate((e) => e === document.activeElement));
  assert.equal(await fmNote.getAttribute("aria-describedby"), null);
  await openBank.focus();
  await page.locator('.chord-sheet button[data-chord="C/E"]').hover();
  await page
    .getByRole("tooltip", { name: "Cómo tocar C/E", exact: true })
    .waitFor();
  assert.equal(await preview.locator("svg").count(), 0);
  assert(
    await preview
      .getByText("Sin diagrama para este acorde", { exact: true })
      .isVisible(),
  );
  await page.locator('.chord-sheet button[data-chord="Bb"]').hover();
  await page
    .getByRole("tooltip", { name: "Cómo tocar Bb", exact: true })
    .waitFor();
  assert(
    await preview.getByText("Si bemol mayor", { exact: true }).isVisible(),
  );
  assert.equal(await preview.count(), 1);
  await page.mouse.move(1, 1);
  await preview.waitFor({ state: "hidden" });
  check(
    "Diagramas con teclado y Escape conservan el foco; cambios de hover y bemoles funcionan sin inventar digitación para C/E",
  );

  const current = page.getByRole("button", {
    name: "Ver diagrama del acorde actual",
    exact: true,
  });
  await page
    .getByRole("slider", { name: "Posición de reproducción" })
    .fill("1500");
  await current.hover();
  await page
    .getByRole("tooltip", { name: "Cómo tocar Fm", exact: true })
    .waitFor();
  await page
    .getByRole("slider", { name: "Posición de reproducción" })
    .fill("2700");
  await page
    .getByRole("tooltip", { name: "Cómo tocar C", exact: true })
    .waitFor();
  assert(await preview.getByText("Do mayor", { exact: true }).isVisible());
  await current.click();
  await dialog
    .getByRole("heading", { name: "Do mayor", exact: true })
    .waitFor();
  await page.keyboard.press("Escape");
  await openBank.focus();
  await preview.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Secuencia", exact: true }).click();
  await page
    .locator(".sequence-row")
    .filter({ has: page.locator("strong", { hasText: /^Fm$/ }) })
    .hover();
  await page
    .getByRole("tooltip", { name: "Cómo tocar Fm", exact: true })
    .waitFor();
  await page.screenshot({ path: path.join(output, "06-hover-sequence.png") });
  await page.mouse.move(1, 1);
  await preview.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Secuencia", exact: true }).click();
  assert.deepEqual(
    (await invoke("get_song", { id: song.id })).edits,
    hoverBefore.edits,
  );
  check(
    "El diagrama del reproductor cambia con el acorde, su clic abre el banco y la secuencia también tiene hover sin modificar datos",
  );

  const instrumentalDocument = await invoke("get_song", { id: song.id });
  await invoke("save_edits", {
    id: song.id,
    expectedRevision: instrumentalDocument.revision,
    edits: { lyrics: [], chords: instrumentalDocument.edits.chords },
  });
  await page.reload();
  await page
    .getByRole("button", { name: /Banco de prueba/ })
    .first()
    .click();
  const instrumentalFm = page.locator(
    '.sheet-instrumental button[data-chord="Fm"]',
  );
  await instrumentalFm.hover();
  await page
    .getByRole("tooltip", { name: "Cómo tocar Fm", exact: true })
    .waitFor();
  await instrumentalFm.click();
  assert.equal(
    await page
      .getByRole("slider", { name: "Posición de reproducción" })
      .inputValue(),
    "1200",
  );
  await page
    .getByRole("button", { name: "Editar resultado", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await preview.waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: "Acompañamiento", exact: true })
    .click();
  await instrumentalFm.hover();
  await page
    .getByRole("tooltip", { name: "Cómo tocar Fm", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Mis Acordes", exact: true }).click();
  await preview.waitFor({ state: "hidden" });
  check(
    "Los instrumentales muestran diagrama y mantienen el salto al audio; editar o salir de la canción retira la vista flotante",
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  check("Sin errores JavaScript ni solicitudes externas");
  await fs.writeFile(
    path.join(output, "result.json"),
    JSON.stringify(
      { passed: true, checks, errors, external, output, executable, dataDir },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ passed: true, checks: checks.length, output }));
} catch (error) {
  await page
    ?.screenshot({ path: path.join(output, "failure.png") })
    .catch(() => {});
  await fs.writeFile(
    path.join(output, "result.json"),
    JSON.stringify(
      { passed: false, error: String(error), checks, errors, external, output },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser?.close().catch(() => {});
  child.kill();
  await log.close();
}
