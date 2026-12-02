import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Check,
  FileDown,
  FolderOpen,
  Info,
  LoaderCircle,
  Save,
  ShieldCheck,
  WifiOff,
  X,
} from "lucide-react";
import { api } from "../lib/ipc";
import type { Diagnostics, Settings } from "../lib/types";

export function SettingsDialog({
  settings,
  diagnostics,
  onClose,
  onChanged,
  notify,
}: {
  settings: Settings;
  diagnostics: Diagnostics;
  onClose: () => void;
  onChanged: () => Promise<void>;
  notify: (m: string, e?: boolean) => void;
}) {
  const [draft, setDraft] = useState(settings);
  const [busy, setBusy] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const chooseModel = async () => {
    try {
      const path = await open({
        title: "Seleccionar modelo Whisper GGML local",
        multiple: false,
        filters: [{ name: "Whisper GGML", extensions: ["bin"] }],
      });
      if (!path || Array.isArray(path)) return;
      setBusy(true);
      await api.settings(draft);
      const next = await api.model(path);
      setDraft(next);
      await onChanged();
      notify(
        "Modelo copiado a la biblioteca local. Ya puedes transcribir sin conexión.",
      );
    } catch (e) {
      notify(String(e), true);
    } finally {
      setBusy(false);
    }
  };
  const chooseTool = async (key: keyof Settings) => {
    try {
      const path = await open({
        title: "Seleccionar ejecutable local",
        multiple: false,
      });
      if (path && !Array.isArray(path))
        setDraft((previous) => ({ ...previous, [key]: path }));
    } catch (e) {
      notify(String(e), true);
    }
  };
  const persist = async () => {
    try {
      setBusy(true);
      await api.settings(draft);
      await onChanged();
      notify("Ajustes guardados.");
      onClose();
    } catch (e) {
      notify(String(e), true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <section
        className="dialog settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <button
          className="dialog-close icon-button"
          aria-label="Cerrar ajustes"
          disabled={busy}
          onClick={onClose}
        >
          <X size={20} />
        </button>
        <span className="eyebrow">A TU MANERA, EN TU EQUIPO</span>
        <h2 id="settings-title">Ajustes</h2>
        <p>
          Prepara lo necesario una vez. Después, toca sin depender de internet.
        </p>
        <div className="settings-scroll">
          <section className="setting-section">
            <div className="setting-heading">
              <ShieldCheck size={20} />
              <div>
                <h3>Todo se procesa aquí.</h3>
                <p>
                  La letra y los acordes nunca se envían a un servicio externo.
                </p>
              </div>
            </div>
            <label className="offline-setting">
              <span>
                <strong>
                  <WifiOff size={16} /> Modo sin conexión
                </strong>
                <small>
                  {draft.offline
                    ? "Descargas de YouTube deshabilitadas."
                    : "YouTube disponible al importar un enlace."}
                </small>
              </span>
              <input
                type="checkbox"
                className="switch-input"
                checked={draft.offline}
                onChange={(e) =>
                  setDraft({ ...draft, offline: e.target.checked })
                }
              />
            </label>
          </section>
          <section className="setting-section">
            <div className="setting-heading">
              <FileDown size={20} />
              <div>
                <h3>Modelo de transcripción</h3>
                <p>Whisper multilingüe en formato GGML de whisper.cpp.</p>
              </div>
            </div>
            <div className="model-status">
              <span
                className={`tool-dot ${diagnostics.model.available ? "available" : ""}`}
              >
                {diagnostics.model.available ? (
                  <Check size={13} />
                ) : (
                  <Info size={13} />
                )}
              </span>
              <div>
                <strong>
                  {draft.model_path
                    ? draft.model_path.split(/[\\/]/).at(-1)
                    : "Todavía no hay un modelo instalado"}
                </strong>
                <small>{diagnostics.model.detail}</small>
              </div>
              <button
                className="button small"
                disabled={busy}
                onClick={() => void chooseModel()}
              >
                {busy ? (
                  <LoaderCircle size={15} className="spin" />
                ) : (
                  <FolderOpen size={15} />
                )}{" "}
                Importar modelo
              </button>
            </div>
            <p className="setting-note">
              Se copia desde un archivo de tu disco. No se descarga nada
              automáticamente. Usa un modelo multilingüe para canciones en
              español.
            </p>
            <div className="settings-two-col">
              <label className="field-label">
                Idioma de la canción
                <select
                  className="text-input"
                  value={draft.language}
                  onChange={(e) =>
                    setDraft({ ...draft, language: e.target.value })
                  }
                >
                  <option value="es">Español</option>
                  <option value="auto">Detectar automáticamente</option>
                  <option value="en">Inglés</option>
                  <option value="pt">Portugués</option>
                  <option value="fr">Francés</option>
                  <option value="it">Italiano</option>
                  <option value="de">Alemán</option>
                </select>
              </label>
              <label className="field-label">
                Hilos de CPU
                <input
                  className="text-input"
                  type="number"
                  min={1}
                  max={64}
                  value={draft.threads}
                  onChange={(e) =>
                    setDraft({ ...draft, threads: Number(e.target.value) })
                  }
                />
              </label>
            </div>
          </section>
          <section className="setting-section">
            <h3>Herramientas locales</h3>
            <div className="tools-grid">
              {diagnostics.tools.map((tool) => (
                <div className="tool-chip" key={tool.name}>
                  <span
                    className={`status-dot ${tool.available ? "" : "missing"}`}
                  />
                  {tool.name}
                  <small>{tool.available ? "Disponible" : "Falta"}</small>
                </div>
              ))}
            </div>
            <button
              className="text-button"
              onClick={() => setAdvanced(!advanced)}
            >
              {advanced ? "Ocultar" : "Configurar"} rutas de herramientas
            </button>
            {advanced && (
              <div className="advanced-paths">
                {(
                  [
                    "ffmpeg_path",
                    "ffprobe_path",
                    "whisper_path",
                    "ytdlp_path",
                    "deno_path",
                  ] as const
                ).map((key, i) => (
                  <label className="field-label" key={key}>
                    {["FFmpeg", "FFprobe", "Whisper CLI", "yt-dlp", "Deno"][i]}
                    <div className="path-field">
                      <input
                        className="text-input"
                        value={draft[key]}
                        onChange={(e) =>
                          setDraft({ ...draft, [key]: e.target.value })
                        }
                        spellCheck={false}
                      />
                      <button
                        className="icon-button"
                        aria-label={`Buscar ${key}`}
                        onClick={() => void chooseTool(key)}
                      >
                        <FolderOpen size={17} />
                      </button>
                    </div>
                  </label>
                ))}
              </div>
            )}
          </section>
          <section className="setting-section storage-setting">
            <h3>Tu biblioteca local</h3>
            <p>{diagnostics.data_dir}</p>
            <small>
              Las canciones, las correcciones y los modelos se guardan aquí.
            </small>
          </section>
          {diagnostics.recovery_notice && (
            <div className="notice">{diagnostics.recovery_notice}</div>
          )}
        </div>
        <div className="dialog-footer">
          <button className="button" disabled={busy} onClick={onClose}>
            Cerrar
          </button>
          <button
            className="button primary"
            disabled={
              busy ||
              draft.threads < 1 ||
              draft.threads > 64 ||
              !Number.isInteger(draft.threads)
            }
            onClick={() => void persist()}
          >
            {busy ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Save size={16} />
            )}{" "}
            Guardar ajustes
          </button>
        </div>
      </section>
    </div>
  );
}
