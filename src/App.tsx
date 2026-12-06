import { useCallback, useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Check,
  FolderOpen,
  Guitar,
  Link2,
  LoaderCircle,
  Lock,
  Music2,
  Search,
  Settings2,
  UploadCloud,
  X,
} from "lucide-react";
import { api, isTauri } from "./lib/ipc";
import { clock, isFinished } from "./lib/timeline";
import type { Bootstrap, Progress, SongDocument } from "./lib/types";
import { SongWorkspace } from "./components/SongWorkspace";
import { SettingsDialog } from "./components/SettingsDialog";
import { ChordBankDialog } from "./components/ChordBankDialog";
import { mergeSong } from "./lib/songMerge";
import { TitleEditor } from "./components/TitleEditor";
import { SongMenu } from "./components/SongMenu";
import { hsvToHex, tintVars } from "./lib/color";
import { DiscardChangesDialog } from "./components/DiscardChangesDialog";

const songHue = (song: {
  id: string;
  color?: number | null;
  tint?: string | null;
}) => {
  const tint = song.tint ? tintVars(song.tint) : null;
  if (tint) return tint.hue;
  if (typeof song.color === "number") return song.color;
  let h = 7;
  for (const c of song.id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
};
const songStyle = (song: {
  id: string;
  color?: number | null;
  tint?: string | null;
}) =>
  ({
    "--hue": songHue(song),
    "--sat": (song.tint && tintVars(song.tint)?.sat) ?? 1,
  }) as React.CSSProperties;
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
  const [chordBank, setChordBank] = useState<{ label?: string } | null>(null);
  const [youtubeOpen, setYoutubeOpen] = useState(false);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const dirty = useRef(false);
  const [discardQuestion, setDiscardQuestion] = useState<{
    answer: (discard: boolean) => void;
  } | null>(null);
  const discardPending = useRef<Promise<boolean> | null>(null);
  const confirmDiscard = useCallback(() => {
    if (!dirty.current) return Promise.resolve(true);
    if (discardPending.current) return discardPending.current;
    const question = new Promise<boolean>((resolve) => {
      setDiscardQuestion({
        answer: (discard) => {
          discardPending.current = null;
          setDiscardQuestion(null);
          resolve(discard);
        },
      });
    });
    discardPending.current = question;
    return question;
  }, []);
  const ensureCloseGuard = useRef<(() => Promise<void>) | null>(null);
  const completed = useRef(new Set<string>());
  const removed = useRef(new Set<string>());
  const notify = useCallback(
    (message: string, error = false) => setToast({ message, error }),
    [],
  );
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(
    null,
  );
  // Color, candado y título no cambian el contenido: se reflejan en la lista.
  const patchMeta = (saved: SongDocument) =>
    setData((current) =>
      current
        ? {
            ...current,
            songs: current.songs.map((s) =>
              s.id === saved.id
                ? {
                    ...s,
                    title: saved.title,
                    color: saved.color,
                    tint: saved.tint,
                    locked: saved.locked,
                  }
                : s,
            ),
          }
        : current,
    );
  const songAction = async (action: Promise<SongDocument>) => {
    try {
      patchMeta(await action);
    } catch (e) {
      notify(String(e), true);
    }
  };
  // Un solo cambio de título se refleja en la lista, el encabezado y el progreso.
  const renameSong = (id: string, title: string) =>
    songAction(api.rename(id, title));
  const refresh = useCallback(async () => {
    await ensureCloseGuard.current?.();
    const next = await api.bootstrap();
    setData((current) => ({
      ...next,
      songs: next.songs
        .filter((s) => !removed.current.has(s.id))
        .map((s) => {
          const old = current?.songs.find((prior) => prior.id === s.id);
          return old ? mergeSong(old, s) : s;
        }),
    }));
    setJob(
      next.current_job && !isFinished(next.current_job.stage)
        ? next.current_job
        : null,
    );
    setStartupError("");
    return next;
  }, []);
  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | undefined;
    if (isTauri()) {
      let registration: Promise<void> | undefined;
      let answering = false;
      ensureCloseGuard.current = () =>
        (registration ??= api
          .closeRequested(() => {
            if (!alive || answering) return;
            answering = true;
            void confirmDiscard()
              .then((allow) => {
                if (!alive) return;
                answering = false;
                return api.answerCloseRequest(allow);
              })
              .catch((error) => {
                if (alive) notify(String(error), true);
              });
          })
          .then((dispose) => {
            if (!alive) return dispose();
            unlisten = dispose;
            return api.registerCloseGuard();
          })
          .catch((error) => {
            unlisten?.();
            unlisten = undefined;
            registration = undefined;
            throw error;
          }));
    }
    void (async () => {
      await ensureCloseGuard.current?.();
      if (alive) await refresh();
    })().catch((e) => {
      if (alive) setStartupError(String(e));
    });
    return () => {
      alive = false;
      unlisten?.();
    };
  }, [confirmDiscard, notify, refresh]);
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
                ? "Análisis cancelado."
                : p.stage === "completed_with_warnings"
                  ? "Análisis guardado con avisos."
                  : p.message || "Análisis terminado.",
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
  const navigate = useCallback(
    async (id: string | null) => {
      if (!(await confirmDiscard())) return false;
      dirty.current = false;
      setSelected(id);
      return true;
    },
    [confirmDiscard],
  );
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
      if (!(await confirmDiscard())) return;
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
        notify("Archivo importado.");
      } catch (e) {
        notify(String(e), true);
      } finally {
        setBusy(false);
      }
    },
    [busy, notify, refresh, confirmDiscard],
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
  const startAnalysis = async (song: SongDocument) => {
    try {
      const queued = await api.analyze(song.id, true);
      if (!completed.current.has(queued.job_id)) setJob(queued);
    } catch (e) {
      notify(String(e), true);
    }
  };
  const importYoutube = async () => {
    if (!data || busy) return;
    if (!(await confirmDiscard())) return;
    try {
      setBusy(true);
      const song = await api.importYoutube(youtubeUrl);
      setYoutubeOpen(false);
      setYoutubeUrl("");
      await refresh();
      dirty.current = false;
      setSelected(song.id);
      await startAnalysis(song);
    } catch (e) {
      notify(String(e), true);
    } finally {
      setBusy(false);
    }
  };
  const song = data?.songs.find((s) => s.id === selected);
  const visible =
    data?.songs.filter((s) =>
      s.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
    ) ?? [];
  return (
    <div className="app-shell">
      <header className="app-toolbar">
        <button
          className="app-title"
          onClick={() => navigate(null)}
          title="Mis Acordes"
        >
          <img src="/app-mark.svg" alt="" />
          <span>Mis Acordes</span>
        </button>
        <div className="toolbar-actions">
          <button
            className="button"
            onClick={() => void importPath()}
            disabled={busy}
          >
            <FolderOpen size={19} />
            {busy ? "Importando…" : "Abrir archivo"}
          </button>
          <button
            className="button"
            onClick={() => setYoutubeOpen(true)}
            disabled={busy}
          >
            <Link2 size={18} /> YouTube
          </button>
        </div>
        <div className="toolbar-spacer" />
        <button className="button" onClick={() => setChordBank({})}>
          <Guitar size={19} /> Acordes
        </button>
        <button
          className="button"
          aria-label="Abrir ajustes"
          onClick={() => setSettingsOpen(true)}
        >
          <Settings2 size={18} /> Ajustes
        </button>
      </header>
      <aside className="sidebar" aria-label="Canciones">
        <div className="side-heading">
          <strong>Canciones</strong>
          {!!data?.songs.length && <span>{data.songs.length}</span>}
        </div>
        {!!data?.songs.length && (
          <label className="search-field">
            <Search size={17} />
            <input
              placeholder="Buscar"
              aria-label="Buscar canción"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                aria-label="Limpiar búsqueda"
                onClick={() => setQuery("")}
              >
                <X size={16} />
              </button>
            )}
          </label>
        )}
        <div className="song-list">
          {visible.map((s) =>
            renaming === s.id ? (
              <div
                key={s.id}
                className="song-item selected"
                style={songStyle(s)}
              >
                <Music2 size={18} />
                <span>
                  <TitleEditor
                    title={s.title}
                    onCancel={() => setRenaming(null)}
                    onCommit={(title) => {
                      setRenaming(null);
                      void renameSong(s.id, title);
                    }}
                  />
                </span>
              </div>
            ) : (
              <button
                key={s.id}
                className={`song-item ${selected === s.id ? "selected" : ""}`}
                style={songStyle(s)}
                title={`${s.title} (doble clic para renombrar)`}
                onClick={() => selected !== s.id && navigate(s.id)}
                onDoubleClick={() =>
                  s.locked
                    ? notify("La pista está bloqueada. Quita el candado.", true)
                    : setRenaming(s.id)
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenu({ id: s.id, x: e.clientX, y: e.clientY });
                }}
              >
                <Music2 size={18} />
                <span>
                  <strong>{s.title}</strong>
                  <small>
                    {s.duration_ms ? clock(s.duration_ms) : "Sin analizar"}
                    {s.warnings.length ? " · Con avisos" : ""}
                  </small>
                </span>
                {s.locked && (
                  <Lock
                    size={14}
                    className="song-lock"
                    aria-label="Bloqueada"
                  />
                )}
              </button>
            ),
          )}
          {!visible.length && (
            <p className="sidebar-empty">
              {query ? "Sin resultados" : "No hay canciones"}
            </p>
          )}
        </div>
        {job && (
          <div className="side-job">
            <div>
              <LoaderCircle size={17} className="spin" />
              <strong>Analizando {Math.round(job.fraction * 100)}%</strong>
            </div>
            <p
              className="renaming-title"
              title="Doble clic para renombrar"
              onDoubleClick={() => setRenaming(job.song_id)}
            >
              {data?.songs.find((s) => s.id === job.song_id)?.title ??
                "Canción"}
            </p>
            <div className="progress-track">
              <i style={{ width: `${job.fraction * 100}%` }} />
            </div>
            <button
              className="button small"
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
      </aside>
      <main className="main-content">
        {startupError && (
          <div className="notice error-notice">
            <strong>No se pudo abrir la biblioteca.</strong>
            <p>
              {isTauri() ? startupError : "Inicia la aplicación de escritorio."}
            </p>
            <button
              className="button"
              onClick={() =>
                void refresh().catch((e) => setStartupError(String(e)))
              }
            >
              Reintentar
            </button>
          </div>
        )}
        {!data && !startupError ? (
          <div className="empty-workspace">
            <LoaderCircle className="spin" />
            <p>Abriendo biblioteca…</p>
          </div>
        ) : song ? (
          <SongWorkspace
            key={song.id}
            song={song}
            job={job}
            modelReady={data?.diagnostics.model.available ?? false}
            onAnalyze={() => startAnalysis(song)}
            onRename={(title) => renameSong(song.id, title)}
            renaming={renaming === song.id}
            onRenaming={(value) => setRenaming(value ? song.id : null)}
            onMenu={(x, y) => setMenu({ id: song.id, x, y })}
            onSaved={(saved) =>
              setData((current) =>
                current
                  ? {
                      ...current,
                      songs: current.songs.map((s) =>
                        s.id === saved.id ? mergeSong(s, saved) : s,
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
            onOpenChords={(label) => setChordBank({ label })}
            onDelete={async () => {
              const warning = await api.deleteSong(song.id, song.revision);
              removed.current.add(song.id);
              dirty.current = false;
              setData((current) =>
                current
                  ? {
                      ...current,
                      songs: current.songs.filter((s) => s.id !== song.id),
                    }
                  : current,
              );
              setSelected((current) => (current === song.id ? null : current));
              notify(warning ?? "Canción eliminada.", !!warning);
            }}
            onPrepareStems={async () => {
              const queued = await api.prepareStems(song.id);
              if (!completed.current.has(queued.job_id)) setJob(queued);
            }}
          />
        ) : (
          <div className="empty-workspace">
            <Music2 size={40} strokeWidth={1.2} />
            <h1>
              {data?.songs.length
                ? "Selecciona una canción"
                : "Abre una canción"}
            </h1>
            {!data?.songs.length && (
              <>
                <p>Arrastra un archivo de audio o video aquí.</p>
                <button
                  className="button primary"
                  onClick={() => void importPath()}
                  disabled={busy}
                >
                  <FolderOpen size={19} /> Abrir archivo
                </button>
              </>
            )}
          </div>
        )}
      </main>
      {drag && (
        <div className="drop-overlay">
          <UploadCloud size={45} />
          <h2>Soltar archivo</h2>
        </div>
      )}
      {menu &&
        (() => {
          const target = data?.songs.find((x) => x.id === menu.id);
          return target ? (
            <SongMenu
              x={menu.x}
              y={menu.y}
              color={target.tint ?? null}
              shown={
                target.tint ??
                hsvToHex({ h: songHue(target), s: 0.42, v: 0.92 })
              }
              locked={!!target.locked}
              onClose={() => setMenu(null)}
              onColor={(hex) => void songAction(api.setColor(target.id, hex))}
              onRename={() => setRenaming(target.id)}
              onLock={(locked) =>
                void songAction(api.setLock(target.id, locked))
              }
            />
          ) : null;
        })()}
      {toast && (
        <div
          className={`toast ${toast.error ? "toast-error" : ""}`}
          role={toast.error ? "alert" : "status"}
        >
          <span>{toast.error ? "!" : <Check size={19} />}</span>
          <p>{toast.message}</p>
          <button aria-label="Cerrar aviso" onClick={() => setToast(null)}>
            <X size={18} />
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
      {discardQuestion && (
        <DiscardChangesDialog onAnswer={discardQuestion.answer} />
      )}
      {chordBank && (
        <ChordBankDialog
          initialLabel={chordBank.label}
          onClose={() => setChordBank(null)}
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
              <X size={21} />
            </button>
            <h2 id="youtube-heading">Abrir desde YouTube</h2>
            <label className="field-label" htmlFor="youtube-url">
              Enlace del video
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
                if (e.key === "Enter" && data && !busy) void importYoutube();
              }}
            />
            <div className="dialog-footer">
              <button
                className="button"
                disabled={busy}
                onClick={() => setYoutubeOpen(false)}
              >
                Cancelar
              </button>
              <button
                className="button primary"
                disabled={!youtubeUrl.trim() || busy || !data || !!job}
                onClick={() => void importYoutube()}
              >
                {busy && <LoaderCircle size={18} className="spin" />} Descargar
                y analizar
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
