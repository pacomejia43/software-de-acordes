import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Check, FolderOpen, Info, LoaderCircle, Save, X } from "lucide-react";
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
  const threadLimit = diagnostics.transcription_thread_limit ?? 64;
  const [draft, setDraft] = useState(settings);
  const [busy, setBusy] = useState(false);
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
  const chooseSeparator = async () => {
    try {
      const path = await open({
        title: "Carpeta del separador local",
        directory: true,
        multiple: false,
      });
      if (path && !Array.isArray(path))
        setDraft((previous) => ({ ...previous, separator_path: path }));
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
          <X size={22} />
        </button>
        <h2 id="settings-title">Ajustes</h2>
        <div className="settings-scroll">
          <section className="setting-section">
            <label className="check-label">
              <input
                type="checkbox"
                checked={draft.offline}
                onChange={(e) =>
                  setDraft({ ...draft, offline: e.target.checked })
                }
              />{" "}
              Sin conexión
            </label>
            <p className="setting-note">
              Deshabilita las descargas de YouTube y la publicación al visor de
              la banda. El análisis siempre es local.
            </p>
          </section>
          <section className="setting-section">
            <label className="check-label">
              <input
                type="checkbox"
                checked={draft.separate_sources}
                onChange={(e) =>
                  setDraft({ ...draft, separate_sources: e.target.checked })
                }
              />{" "}
              Separar voz antes de analizar
            </label>
            <p className="setting-note">
              Experimental: acordes desde el acompañamiento y letra desde la
              voz. Tarda más; todo se procesa en tu equipo.
            </p>
            <div className="model-status">
              <span
                className={`tool-dot ${diagnostics.separation.available ? "available" : ""}`}
              >
                {diagnostics.separation.available ? (
                  <Check size={18} />
                ) : (
                  <Info size={18} />
                )}
              </span>
              <div>
                <strong>
                  {diagnostics.separation.available
                    ? "Separador local listo"
                    : "Falta preparar el separador"}
                </strong>
                <small>
                  {diagnostics.separation.available
                    ? "Por CPU · sin conexión"
                    : "El análisis directo sigue disponible"}
                </small>
              </div>
              <button
                className="button"
                disabled={busy}
                onClick={() => void chooseSeparator()}
              >
                <FolderOpen size={18} /> Elegir carpeta
              </button>
            </div>
          </section>
          <section className="setting-section">
            <h3>Visor de la banda</h3>
            <p className="setting-note">
              Publicar envía solo letra, acordes y tiempos; nunca el audio.
              Requiere desactivar «Sin conexión».
            </p>
            <label className="field-label">
              Dirección del visor
              <input
                className="text-input"
                type="url"
                placeholder="https://tu-banda.vercel.app"
                value={draft.publish_url}
                onChange={(e) =>
                  setDraft({ ...draft, publish_url: e.target.value })
                }
              />
            </label>
            <label className="field-label">
              Llave de publicación
              <input
                className="text-input"
                type="password"
                autoComplete="off"
                value={draft.publish_key}
                onChange={(e) =>
                  setDraft({ ...draft, publish_key: e.target.value })
                }
              />
            </label>
          </section>
          <section className="setting-section">
            <h3>Transcripción</h3>
            <div className="model-status">
              <span
                className={`tool-dot ${diagnostics.model.available ? "available" : ""}`}
              >
                {diagnostics.model.available ? (
                  <Check size={18} />
                ) : (
                  <Info size={18} />
                )}
              </span>
              <div>
                <strong>
                  {draft.model_path
                    ? draft.model_path.split(/[\\/]/).at(-1)
                    : "Falta un modelo Whisper"}
                </strong>
                <small>
                  {diagnostics.model.available
                    ? "Listo"
                    : diagnostics.model.detail}
                </small>
              </div>
              <button
                className="button"
                disabled={busy}
                onClick={() => void chooseModel()}
              >
                {busy ? (
                  <LoaderCircle size={18} className="spin" />
                ) : (
                  <FolderOpen size={18} />
                )}{" "}
                Importar modelo
              </button>
            </div>
            <div className="settings-two-col">
              <label className="field-label">
                Idioma
                <select
                  className="text-input"
                  value={draft.language}
                  onChange={(e) =>
                    setDraft({ ...draft, language: e.target.value })
                  }
                >
                  <option value="es">Español</option>
                  <option value="auto">Automático</option>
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
                  max={threadLimit}
                  value={draft.threads}
                  onChange={(e) =>
                    setDraft({ ...draft, threads: Number(e.target.value) })
                  }
                />
                {diagnostics.transcription_thread_limit != null && (
                  <span className="muted">
                    Máximo de esta plataforma: {threadLimit} hilos.
                  </span>
                )}
              </label>
            </div>
          </section>
          <details className="setting-section advanced-settings">
            <summary>Herramientas y archivos</summary>
            <div className="tools-grid">
              {diagnostics.tools.map((tool) => (
                <div className="tool-chip" key={tool.name}>
                  <span
                    className={`status-dot ${tool.available ? "" : "missing"}`}
                  />
                  {tool.name}
                  <span>{tool.available ? "Disponible" : "Falta"}</span>
                </div>
              ))}
            </div>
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
                      <FolderOpen size={20} />
                    </button>
                  </div>
                </label>
              ))}
            </div>
            <h3>Biblioteca</h3>
            <p className="storage-path">{diagnostics.data_dir}</p>
            <p className="setting-note">
              Acordes mayores y menores: detector experimental.
            </p>
          </details>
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
              draft.threads > threadLimit ||
              !Number.isInteger(draft.threads)
            }
            onClick={() => void persist()}
          >
            {busy ? (
              <LoaderCircle size={18} className="spin" />
            ) : (
              <Save size={18} />
            )}{" "}
            Guardar
          </button>
        </div>
      </section>
    </div>
  );
}
