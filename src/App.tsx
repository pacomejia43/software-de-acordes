import { useCallback, useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Disc3,
  FileAudio2,
  FolderOpen,
  Headphones,
  Library,
  Link2,
  LoaderCircle,
  Music2,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  UploadCloud,
  WifiOff,
  X,
} from "lucide-react";
import { api, isTauri } from "./lib/ipc";
import { clock, isFinished } from "./lib/timeline";
import type { Bootstrap, Progress, SongDocument } from "./lib/types";
import { Brand } from "./components/Brand";
import { SongWorkspace } from "./components/SongWorkspace";
import { SettingsDialog } from "./components/SettingsDialog";

export default function App() {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [job, setJob] = useState<Progress | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  const [startupError, setStartupError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [youtubeOpen, setYoutubeOpen] = useState(false);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const dirty = useRef(false);
  const completed = useRef(new Set<string>());
  const notify = useCallback(
    (message: string, error = false) => setToast({ message, error }),
    [],
  );
  const refresh = useCallback(async () => {
    const next = await api.bootstrap();
    setData(next);
    setJob(
      next.current_job && !isFinished(next.current_job.stage)
        ? next.current_job
        : null,
    );
    setStartupError("");
    return next;
  }, []);
  useEffect(() => {
    void refresh().catch((e) => setStartupError(String(e)));
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.error ? 10000 : 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    let unlisten: (() => void) | undefined;
    void api
      .progress((p) => {
        if (!alive) return;
        if (isFinished(p.stage)) {
          completed.current.add(p.job_id);
          setJob(null);
          notify(
            p.stage === "failed"
              ? p.message
              : p.stage === "cancelled"
                ? "Análisis cancelado. Tus resultados anteriores están guardados."
                : p.stage === "completed_with_warnings"
                  ? "Resultado guardado. Hay detalles para revisar."
                  : "Tu canción está lista para tocar.",
            p.stage === "failed",
          );
          void refresh().catch((e) => notify(String(e), true));
        } else setJob(p);
      })
      .then((fn) => {
        if (alive) unlisten = fn;
        else fn();
      })
      .catch((e) => notify(String(e), true));
    return () => {
      alive = false;
      unlisten?.();
    };
  }, [notify, refresh]);
  const navigate = useCallback((id: string | null) => {
    if (
      dirty.current &&
      !window.confirm("Hay cambios sin guardar. ¿Quieres descartarlos?")
    )
      return false;
    dirty.current = false;
    setSelected(id);
    return true;
  }, []);
  const importPath = useCallback(
    async (path?: string) => {
      if (busy) return;
      if (!isTauri()) {
        notify(
          "Abre la aplicación de escritorio para importar y analizar tus archivos.",
          true,
        );
        return;
      }
      if (
        dirty.current &&
        !window.confirm("Hay cambios sin guardar. ¿Quieres descartarlos?")
      )
        return;
      try {
        const chosen =
          path ??
          (await open({
            multiple: false,
            title: "Elige una canción o un video",
            filters: [
              {
                name: "Audio y video",
                extensions: [
                  "mp3",
                  "wav",
                  "flac",
                  "m4a",
                  "aac",
                  "ogg",
                  "opus",
                  "mp4",
                  "mkv",
                  "webm",
                  "mov",
                  "aif",
                  "aiff",
                  "wma",
                ],
              },
              { name: "Todos los archivos", extensions: ["*"] },
            ],
          }));
        if (!chosen || Array.isArray(chosen)) return;
        setBusy(true);
        const song = await api.importFile(chosen);
        await refresh();
        dirty.current = false;
        setSelected(song.id);
        notify("Archivo importado. Ya puedes analizar la canción.");
      } catch (e) {
        notify(String(e), true);
      } finally {
        setBusy(false);
      }
    },
    [busy, notify, refresh],
  );
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    let dispose: (() => void) | undefined;
    void getCurrentWindow()
      .onDragDropEvent((event) => {
        if (!alive) return;
        if (event.payload.type === "drop") {
          setDrag(false);
          const path = event.payload.paths[0];
          if (path) void importPath(path);
        } else
          setDrag(
            event.payload.type === "enter" || event.payload.type === "over",
          );
      })
      .then((fn) => {
        if (alive) dispose = fn;
        else fn();
      });
    return () => {
      alive = false;
      dispose?.();
    };
  }, [importPath]);
  const startAnalysis = async (song: SongDocument, withLyrics: boolean) => {
    try {
      const queued = await api.analyze(song.id, withLyrics);
      if (!completed.current.has(queued.job_id)) setJob(queued);
    } catch (e) {
      notify(String(e), true);
    }
  };
  const importYoutube = async () => {
    if (!data || busy) return;
    if (
      dirty.current &&
      !window.confirm("Hay cambios sin guardar. ¿Quieres descartarlos?")
    )
      return;
    try {
      setBusy(true);
      const song = await api.importYoutube(youtubeUrl);
      setYoutubeOpen(false);
      setYoutubeUrl("");
      await refresh();
      dirty.current = false;
      setSelected(song.id);
      await startAnalysis(song, true);
    } catch (e) {
      notify(String(e), true);
    } finally {
      setBusy(false);
    }
  };
  const toggleOffline = async () => {
    if (!data) return;
    try {
      await api.settings({ ...data.settings, offline: !data.settings.offline });
      await refresh();
    } catch (e) {
      notify(String(e), true);
    }
  };
  const song = data?.songs.find((s) => s.id === selected);
  const visible =
    data?.songs.filter((s) =>
      s.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
    ) ?? [];
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <div className="side-eyebrow">TU ESPACIO</div>
        <button
          className={`nav-item ${!selected ? "active" : ""}`}
          onClick={() => navigate(null)}
        >
          <Library size={19} />
          <span>Biblioteca</span>
          <span className="count">{data?.songs.length ?? 0}</span>
        </button>
        <button
          className="nav-item"
          onClick={() => void importPath()}
          disabled={busy}
        >
          <Plus size={19} />
          <span>Añadir canción</span>
        </button>
        {!!data?.songs.length && (
          <>
            <div className="side-eyebrow recent-title">RECIENTES</div>
            <div className="recent-list">
              {data.songs.slice(0, 6).map((s) => (
                <button
                  key={s.id}
                  title={s.title}
                  className={`recent-song ${selected === s.id ? "selected" : ""}`}
                  onClick={() => navigate(s.id)}
                >
                  <Music2 size={15} />
                  <span>{s.title}</span>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="sidebar-bottom">
          {job && (
            <div className="side-job">
              <div>
                <LoaderCircle size={15} className="spin" />
                <span>Análisis en curso</span>
              </div>
              <strong>
                {data?.songs.find((s) => s.id === job.song_id)?.title ??
                  "Tu canción"}
              </strong>
              <div className="progress-track">
                <i style={{ width: `${job.fraction * 100}%` }} />
              </div>
              <button
                onClick={() => {
                  void api
                    .cancel(job.job_id)
                    .catch((e) => notify(String(e), true));
                }}
              >
                Cancelar análisis
              </button>
            </div>
          )}
          <div className="local-card">
            <span className="local-icon">
              <ShieldCheck size={19} />
            </span>
            <strong>La música se queda contigo.</strong>
            <p>Tus archivos y tus resultados permanecen en este equipo.</p>
            <span className="local-caption">
              <span className="status-dot" /> Procesamiento local
            </span>
          </div>
          <button
            className="nav-item settings-nav"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings2 size={18} />
            <span>Ajustes</span>
            <small>v0.1</small>
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button onClick={() => navigate(null)}>Biblioteca</button>
            {song && (
              <>
                <ChevronRight size={14} />
                <span>{song.title}</span>
              </>
            )}
          </div>
          <div className="topbar-actions">
            <button
              className={`connection-badge ${data?.settings.offline ? "offline" : ""}`}
              onClick={() => void toggleOffline()}
              title="Cambiar disponibilidad de descargas de YouTube"
            >
              {data?.settings.offline ? (
                <WifiOff size={14} />
              ) : (
                <ArrowDownToLine size={14} />
              )}
              <span>
                {data?.settings.offline
                  ? "Sin conexión"
                  : "Descargas habilitadas"}
              </span>
              <span className="status-dot" />
            </button>
            <button
              className="icon-button"
              aria-label="Abrir ajustes"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings2 size={19} />
            </button>
          </div>
        </header>
        <main className="main-content">
          {startupError && (
            <div className="notice error-notice">
              <strong>No se pudo abrir la biblioteca.</strong>
              <p>
                {isTauri()
                  ? startupError
                  : "Esta vista necesita la aplicación Tauri para acceder a los archivos y ejecutar el análisis local. Inicia la aplicación de escritorio."}
              </p>
              <button
                className="button small"
                onClick={() =>
                  void refresh().catch((e) => setStartupError(String(e)))
                }
              >
                Reintentar
              </button>
            </div>
          )}
          {!data && !startupError ? (
            <div className="loading-view">
              <LoaderCircle className="spin" />
              <p>Abriendo tu biblioteca local…</p>
            </div>
          ) : song ? (
            <SongWorkspace
              key={song.id}
              song={song}
              job={job}
              modelReady={data?.diagnostics.model.available ?? false}
              onAnalyze={(withLyrics) => startAnalysis(song, withLyrics)}
              onSaved={(saved) =>
                setData((current) =>
                  current
                    ? {
                        ...current,
                        songs: current.songs.map((s) =>
                          s.id === saved.id ? saved : s,
                        ),
                      }
                    : current,
                )
              }
              onDirty={(value) => {
                dirty.current = value;
              }}
              notify={notify}
              onSettings={() => setSettingsOpen(true)}
              onBack={() => navigate(null)}
            />
          ) : (
            <>
              <section className="library-hero">
                <div>
                  <div className="eyebrow">
                    <span className="tiny-line" /> HECHO PARA ENCONTRAR TU RITMO
                  </div>
                  <h1>
                    Tu música.
                    <br />
                    <em>Tus acordes.</em>
                  </h1>
                  <p>
                    Encuentra la letra y los acordes de tus canciones.
                    <br />
                    Dale play, escucha y empieza a tocar.
                  </p>
                  <div className="hero-assurance">
                    <ShieldCheck size={16} />
                    <span>Todo el análisis sucede en tu equipo.</span>
                  </div>
                </div>
                <div className="record-art" aria-hidden="true">
                  <div className="record-groove groove-one" />
                  <div className="record-groove groove-two" />
                  <div className="record-groove groove-three" />
                  <div className="record-center">
                    <span>mi</span>
                    <i />
                    <small>ACORDES</small>
                  </div>
                  <div className="floating-chord chord-one">
                    C<small>DO MAYOR</small>
                  </div>
                  <div className="floating-chord chord-two">
                    Am<small>LA MENOR</small>
                  </div>
                  <div className="record-label">
                    ESCUCHAR ES EL PRIMER PASO <ArrowUpRight size={15} />
                  </div>
                </div>
              </section>
              <section className={`import-panel ${drag ? "drag-active" : ""}`}>
                <div className="upload-symbol">
                  <UploadCloud size={28} strokeWidth={1.5} />
                </div>
                <div className="import-copy">
                  <h2>¿Qué quieres tocar hoy?</h2>
                  <p>Arrastra un audio o video, o elígelo desde tu equipo.</p>
                  <small>
                    MP3, WAV, FLAC, M4A, MP4 y más · hasta 2 GiB / 60 min
                  </small>
                </div>
                <div className="import-actions">
                  <button
                    className="button primary"
                    onClick={() => void importPath()}
                    disabled={busy}
                  >
                    {busy ? (
                      <LoaderCircle size={17} className="spin" />
                    ) : (
                      <FolderOpen size={17} />
                    )}{" "}
                    {busy ? "Importando…" : "Elegir archivo"}
                  </button>
                  <button
                    className="text-button"
                    onClick={() => setYoutubeOpen(true)}
                  >
                    <Link2 size={15} /> Usar enlace de YouTube{" "}
                    <ArrowUpRight size={13} />
                  </button>
                </div>
              </section>
              <section className="library-section">
                <div className="section-heading">
                  <div>
                    <h2>
                      Tu biblioteca <span>{data?.songs.length ?? 0}</span>
                    </h2>
                    <p>Canciones guardadas y listas para volver a ellas.</p>
                  </div>
                  {!!data?.songs.length && (
                    <label className="search-field">
                      <Search size={16} />
                      <input
                        placeholder="Buscar canción"
                        aria-label="Buscar canción"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                      {query && (
                        <button
                          aria-label="Limpiar búsqueda"
                          onClick={() => setQuery("")}
                        >
                          <X size={14} />
                        </button>
                      )}
                    </label>
                  )}
                </div>
                {data?.songs.length ? (
                  <div className="song-table">
                    <div className="table-head">
                      <span>CANCIÓN</span>
                      <span>DURACIÓN</span>
                      <span>ESTADO</span>
                      <span />
                    </div>
                    {visible.map((s, i) => (
                      <button
                        className="song-row"
                        key={s.id}
                        onClick={() => navigate(s.id)}
                      >
                        <span className="song-name">
                          <span className={`song-art art-${i % 4}`}>
                            <Disc3 size={25} strokeWidth={1.3} />
                          </span>
                          <span>
                            <strong>{s.title}</strong>
                            <small>
                              {s.source.startsWith("https://")
                                ? "YouTube"
                                : "Archivo local"}{" "}
                              ·{" "}
                              {new Date(s.created_at * 1000).toLocaleDateString(
                                "es-MX",
                                { day: "numeric", month: "short" },
                              )}
                            </small>
                          </span>
                        </span>
                        <span className="song-duration">
                          {s.duration_ms ? clock(s.duration_ms) : "—"}
                        </span>
                        <span>
                          <span
                            className={`song-status ${s.status.startsWith("ready") ? "ready" : ""}`}
                          >
                            {s.status.startsWith("ready") ? (
                              <Check size={12} />
                            ) : (
                              <span className="status-dot" />
                            )}
                            {s.status === "ready"
                              ? "Lista para tocar"
                              : s.status === "ready_with_warnings"
                                ? "Revisar resultado"
                                : "Sin analizar"}
                          </span>
                        </span>
                        <ArrowUpRight size={17} className="row-arrow" />
                      </button>
                    ))}
                    {!visible.length && (
                      <div className="empty-search">
                        No hay canciones con ese nombre.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="empty-library">
                    <div className="empty-strings" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                      <i />
                      <Music2 size={24} />
                    </div>
                    <div>
                      <h3>Tu primera canción está por llegar.</h3>
                      <p>Añade un archivo para descubrir cómo acompañarlo.</p>
                    </div>
                    <span>01 / EMPIEZA A ESCUCHAR</span>
                  </div>
                )}
              </section>
              <footer className="library-footer">
                <span>
                  <FileAudio2 size={15} /> Tus archivos, siempre a mano
                </span>
                <span>
                  <Headphones size={15} /> Escucha y practica a tu ritmo
                </span>
                <span>
                  <ShieldCheck size={15} /> Sin cuentas. Sin nube.
                </span>
              </footer>
            </>
          )}
        </main>
      </div>
      {drag && (
        <div className="drop-overlay">
          <UploadCloud size={48} />
          <h2>Suelta aquí tu canción</h2>
          <p>La copiaremos a tu biblioteca local.</p>
        </div>
      )}
      {toast && (
        <div
          className={`toast ${toast.error ? "toast-error" : ""}`}
          role={toast.error ? "alert" : "status"}
        >
          <span>{toast.error ? "!" : <Check size={17} />}</span>
          <p>{toast.message}</p>
          <button aria-label="Cerrar aviso" onClick={() => setToast(null)}>
            <X size={16} />
          </button>
        </div>
      )}
      {settingsOpen && data && (
        <SettingsDialog
          settings={data.settings}
          diagnostics={data.diagnostics}
          onClose={() => setSettingsOpen(false)}
          onChanged={async () => {
            await refresh();
          }}
          notify={notify}
        />
      )}
      {youtubeOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setYoutubeOpen(false);
          }}
        >
          <section
            className="dialog youtube-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="youtube-heading"
          >
            <button
              className="dialog-close icon-button"
              aria-label="Cerrar"
              disabled={busy}
              onClick={() => setYoutubeOpen(false)}
            >
              <X size={20} />
            </button>
            <div className="dialog-symbol">
              <Link2 size={28} />
            </div>
            <span className="eyebrow">DE YOUTUBE A TUS MANOS</span>
            <h2 id="youtube-heading">Una canción, un enlace.</h2>
            <p>
              Descargaremos el audio. La letra y los acordes se procesarán
              después en este equipo.
            </p>
            <label className="field-label" htmlFor="youtube-url">
              Enlace de un video
            </label>
            <input
              id="youtube-url"
              autoFocus
              className="text-input"
              type="url"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=…"
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  data &&
                  !data.settings.offline &&
                  !busy
                )
                  void importYoutube();
              }}
            />
            {data?.settings.offline && (
              <div className="notice">
                <WifiOff size={17} />
                <div>
                  <strong>El modo sin conexión está activo.</strong>
                  <p>Habilita las descargas para obtener el audio.</p>
                  <button
                    className="text-button"
                    onClick={() => void toggleOffline()}
                  >
                    Habilitar descargas de YouTube <ArrowUpRight size={13} />
                  </button>
                </div>
              </div>
            )}
            <div className="dialog-footer">
              <button
                className="button"
                disabled={busy}
                onClick={() => setYoutubeOpen(false)}
              >
                <ArrowLeft size={15} /> Volver
              </button>
              <button
                className="button primary"
                disabled={
                  !youtubeUrl.trim() ||
                  busy ||
                  !data ||
                  data.settings.offline ||
                  !!job
                }
                onClick={() => void importYoutube()}
              >
                {busy ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <ArrowDownToLine size={16} />
                )}{" "}
                Descargar y analizar
              </button>
            </div>
            <small className="dialog-note">
              Usa contenido propio o que tengas permiso para descargar.
            </small>
          </section>
        </div>
      )}
    </div>
  );
}
