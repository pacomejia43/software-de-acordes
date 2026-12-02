import { useEffect, useMemo, useRef, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import {
  ArrowDownToLine,
  ArrowLeft,
  Check,
  History,
  LoaderCircle,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  X,
  Minus,
  Plus,
  Crosshair,
  Trash2,
} from "lucide-react";
import { api } from "../lib/ipc";
import { activeAt, clock, validateEdits } from "../lib/timeline";
import { chordRepresentatives, readableChords } from "../lib/chordDisplay";
import type {
  ChordSegment,
  LyricSegment,
  Progress,
  SongDocument,
} from "../lib/types";
import { SongEditor } from "./SongEditor";
import { ChordSheet } from "./ChordSheet";
import { SongChordDiagrams } from "./SongChordDiagrams";
import { DeleteSongDialog } from "./DeleteSongDialog";
import { useChordPreview } from "./useChordPreview";

interface Props {
  song: SongDocument;
  job: Progress | null;
  modelReady: boolean;
  onAnalyze: (lyrics: boolean) => Promise<void>;
  onSaved: (song: SongDocument) => void;
  onDirty: (dirty: boolean) => void;
  notify: (message: string, error?: boolean) => void;
  onSettings: () => void;
  onBack: () => void;
  onOpenChords: (label?: string) => void;
  onDelete: () => Promise<void>;
}
export function SongWorkspace({
  song,
  job,
  modelReady,
  onAnalyze,
  onSaved,
  onDirty,
  notify,
  onSettings,
  onBack,
  onOpenChords,
  onDelete,
}: Props) {
  const [lyrics, setLyrics] = useState<LyricSegment[]>(
    song.edits.lyrics ?? song.lyrics,
  );
  const [chords, setChords] = useState<ChordSegment[]>(
    song.edits.chords ?? song.chords,
  );
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [withLyrics, setWithLyrics] = useState(true);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audioSource, setAudioSource] = useState<string | null>(null);
  const [audioError, setAudioError] = useState(false);
  const [rate, setRate] = useState(1);
  const [showHistory, setShowHistory] = useState(false);
  const [showSequence, setShowSequence] = useState(false);
  const [textSize, setTextSize] = useState(20);
  const [following, setFollowing] = useState(true);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const {
    bindings: previewBindings,
    preview,
    dismiss: dismissPreview,
  } = useChordPreview();
  useEffect(dismissPreview, [dismissPreview, editing, song.id, song.revision]);
  const audio = useRef<HTMLAudioElement>(null);
  const activeJob = job?.song_id === song.id ? job : null;
  const busy = !!activeJob;
  const ready = !!song.audio_path;
  useEffect(() => {
    setLyrics(song.edits.lyrics ?? song.lyrics);
    setChords(song.edits.chords ?? song.chords);
    setDirty(false);
    onDirty(false);
  }, [song.id, song.revision]); // A revision changes only after a durable save.
  useEffect(() => {
    let alive = true;
    setAudioError(false);
    setTime(0);
    setPlaying(false);
    setFollowing(true);
    void api
      .audio(song.id)
      .then((src) => {
        if (alive) setAudioSource(src);
      })
      .catch((e) => {
        if (alive) {
          setAudioError(true);
          notify(String(e), true);
        }
      });
    return () => {
      alive = false;
    };
  }, [song.id, song.audio_path, song.analysis.run_id]);
  useEffect(() => {
    if (audio.current) audio.current.playbackRate = rate;
  }, [rate]);
  const markDirty = () => {
    setDirty(true);
    onDirty(true);
  };
  const displayChords = useMemo(() => readableChords(chords), [chords]);
  const representatives = useMemo(
    () => chordRepresentatives(displayChords),
    [displayChords],
  );
  const sequenceChords = useMemo(
    () => displayChords.filter((c) => representatives.get(c) === c),
    [displayChords, representatives],
  );
  const activeChord = activeAt(displayChords, time);
  const activeCue = activeChord && representatives.get(activeChord);
  const waveform = Array.isArray(song.analysis.waveform)
    ? (song.analysis.waveform as number[])
    : [];
  const validation = validateEdits(song.duration_ms, lyrics, chords);
  const seek = (ms: number) => {
    if (audio.current && audioSource) {
      const next = Math.max(0, Math.min(ms, song.duration_ms));
      audio.current.currentTime = next / 1000;
      setTime(next);
    }
  };
  const togglePlay = async () => {
    if (!audio.current || !audioSource) return;
    if (playing) {
      audio.current.pause();
    } else {
      try {
        await audio.current.play();
      } catch (e) {
        notify(`No se pudo reproducir el audio: ${String(e)}`, true);
      }
    }
  };
  const deleteSong = async () => {
    const element = audio.current;
    const source = element?.getAttribute("src");
    const position = element?.currentTime ?? 0;
    element?.pause();
    element?.removeAttribute("src");
    element?.load();
    setPlaying(false);
    try {
      await onDelete();
    } catch (error) {
      if (element && source && element.isConnected) {
        element.src = source;
        element.addEventListener(
          "loadedmetadata",
          () => {
            element.currentTime = position;
          },
          { once: true },
        );
        element.load();
      }
      throw error;
    }
  };
  const saveChanges = async () => {
    if (validation) {
      notify(validation, true);
      return;
    }
    try {
      setSaving(true);
      const saved = await api.save(song.id, song.revision, {
        lyrics:
          JSON.stringify(lyrics) === JSON.stringify(song.lyrics)
            ? null
            : lyrics,
        chords:
          JSON.stringify(chords) === JSON.stringify(song.chords)
            ? null
            : chords,
      });
      onSaved(saved);
      setDirty(false);
      onDirty(false);
      notify("Tus correcciones quedaron guardadas.");
    } catch (e) {
      notify(String(e), true);
    } finally {
      setSaving(false);
    }
  };
  const exportSong = async (format: "txt" | "json") => {
    try {
      const name = song.title.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_");
      const path = await save({
        title: "Exportar canción",
        defaultPath: `${name}.${format}`,
        filters: [
          {
            name: format === "txt" ? "Guía de acordes" : "Proyecto JSON",
            extensions: [format],
          },
        ],
      });
      if (!path) return;
      await api.export(song.id, format, path);
      notify("La exportación está guardada.");
    } catch (e) {
      notify(String(e), true);
    }
  };
  return (
    <div className="song-workspace" {...previewBindings}>
      <div className="song-heading">
        <button
          className="icon-button"
          aria-label="Tu biblioteca"
          title="Volver"
          onClick={onBack}
        >
          <ArrowLeft size={21} />
        </button>
        <h1 title={song.title}>{song.title}</h1>
        <div className="song-heading-actions">
          <label className="check-label">
            <input
              type="checkbox"
              aria-label="También transcribir la letra"
              checked={withLyrics}
              disabled={busy}
              onChange={(e) => setWithLyrics(e.target.checked)}
            />{" "}
            Letra
          </label>
          <button
            className="button"
            aria-label={ready ? "Volver a analizar" : "Analizar canción"}
            disabled={!!job || dirty}
            onClick={() => void onAnalyze(withLyrics)}
          >
            {busy ? (
              <LoaderCircle size={18} className="spin" />
            ) : (
              <Play size={17} />
            )}{" "}
            Analizar
          </button>
          {ready && (
            <>
              <button
                className="icon-button"
                aria-label="Historial de revisiones"
                title="Historial"
                onClick={() => setShowHistory(true)}
              >
                <History size={21} />
              </button>
              <button
                className="button"
                onClick={() => void exportSong("txt")}
                disabled={dirty}
              >
                <ArrowDownToLine size={18} /> Exportar TXT
              </button>
              <button
                className="button"
                onClick={() => void exportSong("json")}
                disabled={dirty}
              >
                JSON
              </button>
            </>
          )}
          <button
            className="icon-button danger-icon"
            aria-label="Eliminar canción"
            title={
              busy
                ? "Termina o cancela el análisis antes de eliminar"
                : "Eliminar canción"
            }
            disabled={busy || saving}
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 size={19} />
          </button>
        </div>
      </div>
      {!!song.warnings.length && (
        <details className="notice warning-notice">
          <summary>
            <strong>Hay detalles para revisar</strong> ({song.warnings.length})
          </summary>
          {song.warnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
        </details>
      )}
      {(!ready || busy) && (
        <section className="analysis-panel">
          <div className="analysis-copy">
            {busy ? (
              <>
                <p>{activeJob.message}</p>
                <div className="analysis-progress">
                  <div
                    className="progress-track"
                    role="progressbar"
                    aria-label="Progreso del análisis"
                    aria-valuenow={Math.round(activeJob.fraction * 100)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <i style={{ width: `${activeJob.fraction * 100}%` }} />
                  </div>
                  <span>{Math.round(activeJob.fraction * 100)}%</span>
                </div>
              </>
            ) : (
              <p>
                Pulsa Analizar para obtener los acordes
                {withLyrics ? " y la letra" : ""}.
              </p>
            )}
            {!busy && withLyrics && !modelReady && (
              <button
                className="text-button model-reminder"
                onClick={onSettings}
              >
                Instalar modelo de letra…
              </button>
            )}
          </div>
          {busy && (
            <button
              className="button"
              onClick={() => {
                void api
                  .cancel(activeJob.job_id)
                  .catch((e) => notify(String(e), true));
              }}
            >
              Cancelar
            </button>
          )}
        </section>
      )}
      {ready && (
        <>
          <section className="player-card">
            <button
              className="current-chord"
              aria-label="Ver diagrama del acorde actual"
              data-chord={
                activeChord?.label !== "N" ? activeChord?.label : undefined
              }
              disabled={!activeChord || activeChord.label === "N"}
              onClick={() => onOpenChords(activeChord?.label)}
            >
              <span>Acorde</span>
              <strong data-testid="current-chord">
                {activeChord?.label && activeChord.label !== "N"
                  ? activeChord.label
                  : "—"}
              </strong>
            </button>
            <div className="player-body">
              <div className="transport">
                <button
                  className="icon-button"
                  aria-label="Retroceder 10 segundos"
                  title="Retroceder 10 s"
                  disabled={!audioSource}
                  onClick={() => seek(time - 10000)}
                >
                  <RotateCcw size={20} />
                </button>
                <button
                  className="play-button"
                  aria-label={playing ? "Pausar" : "Reproducir"}
                  disabled={!audioSource}
                  onClick={() => void togglePlay()}
                >
                  {playing ? (
                    <Pause size={23} fill="currentColor" />
                  ) : (
                    <Play size={23} fill="currentColor" />
                  )}
                </button>
                <button
                  className="icon-button"
                  aria-label="Avanzar 10 segundos"
                  title="Avanzar 10 s"
                  disabled={!audioSource}
                  onClick={() => seek(time + 10000)}
                >
                  <RotateCw size={20} />
                </button>
              </div>
              <div className="waveform">
                <svg
                  viewBox="0 0 1000 86"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  {waveform.length ? (
                    waveform.map((height, i) => (
                      <rect
                        key={i}
                        x={(i * 1000) / waveform.length}
                        y={43 - Math.max(1, height * 35)}
                        width={Math.max(1, 1000 / waveform.length - 1.5)}
                        height={Math.max(2, height * 70)}
                        rx="1"
                        className={
                          i / waveform.length <= time / song.duration_ms
                            ? "wave-played"
                            : "wave-unplayed"
                        }
                      />
                    ))
                  ) : (
                    <path
                      d="M0 43h1000"
                      stroke="currentColor"
                      strokeWidth="1"
                    />
                  )}
                </svg>
                <input
                  className="waveform-seek"
                  type="range"
                  min={0}
                  max={song.duration_ms}
                  step={100}
                  value={Math.min(time, song.duration_ms)}
                  aria-label="Posición de reproducción"
                  disabled={!audioSource}
                  onChange={(e) => seek(Number(e.target.value))}
                />
                <div
                  className="playhead"
                  style={{ left: `${(time / song.duration_ms) * 100}%` }}
                />
              </div>
              <span className="playback-clock">
                {clock(time)} / {clock(song.duration_ms)}
              </span>
              <select
                className="speed-control"
                aria-label="Velocidad de reproducción"
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
              >
                <option value={0.75}>0.75×</option>
                <option value={1}>1×</option>
                <option value={1.25}>1.25×</option>
              </select>
              {audioError && (
                <p className="field-error">
                  No se pudo abrir el audio. Vuelve a analizar la canción.
                </p>
              )}
            </div>
            <audio
              ref={audio}
              src={audioSource ?? undefined}
              preload="metadata"
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime * 1000)}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => {
                setPlaying(false);
                setTime(song.duration_ms);
              }}
              onError={() => {
                setAudioError(true);
                setPlaying(false);
              }}
            />
          </section>
          {!editing && (
            <SongChordDiagrams
              chords={chords}
              activeLabel={activeChord?.label}
              onOpen={onOpenChords}
            />
          )}
          <div className="results-toolbar">
            <div className="results-tabs">
              <button
                className={!editing ? "selected" : ""}
                aria-label="Acompañamiento"
                onClick={() => setEditing(false)}
              >
                Letra y acordes
              </button>
              <button
                className={editing ? "selected" : ""}
                aria-label="Editar resultado"
                disabled={busy}
                onClick={() => setEditing(true)}
              >
                <Pencil size={18} /> Editar{dirty ? " *" : ""}
              </button>
            </div>
            <div className="result-actions">
              {dirty && (
                <button
                  className="button primary"
                  aria-label="Guardar cambios"
                  disabled={!!validation || saving || busy}
                  onClick={() => void saveChanges()}
                >
                  {saving ? (
                    <LoaderCircle size={18} className="spin" />
                  ) : (
                    <Save size={18} />
                  )}{" "}
                  Guardar
                </button>
              )}
              {!editing && (
                <>
                  <button
                    className="button follow-toggle"
                    aria-label="Seguir acorde actual"
                    aria-pressed={following}
                    disabled={!displayChords.some((c) => c.label !== "N")}
                    title={
                      following
                        ? "Desactivar seguimiento automático"
                        : "Volver al acorde actual y seguirlo"
                    }
                    onClick={() => setFollowing(!following)}
                  >
                    <Crosshair size={17} /> Seguir
                  </button>
                  <button
                    className="button sequence-toggle"
                    aria-pressed={showSequence}
                    onClick={() => setShowSequence(!showSequence)}
                  >
                    Secuencia
                  </button>
                  <div className="text-zoom">
                    <button
                      className="icon-button"
                      aria-label="Reducir texto"
                      disabled={textSize <= 16}
                      onClick={() => setTextSize(Math.max(16, textSize - 2))}
                    >
                      <Minus size={18} />
                    </button>
                    <span>{textSize}</span>
                    <button
                      className="icon-button"
                      aria-label="Aumentar texto"
                      disabled={textSize >= 32}
                      onClick={() => setTextSize(Math.min(32, textSize + 2))}
                    >
                      <Plus size={18} />
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
          {editing ? (
            <SongEditor
              duration={song.duration_ms}
              lyrics={lyrics}
              chords={chords}
              disabled={busy || saving}
              error={validation}
              onLyrics={(next) => {
                setLyrics(next);
                markDirty();
              }}
              onChords={(next) => {
                setChords(next);
                markDirty();
              }}
              onReset={() => {
                setLyrics(song.lyrics);
                setChords(song.chords);
                markDirty();
              }}
            />
          ) : (
            <div
              className={`results-grid ${showSequence ? "with-sequence" : ""}`}
            >
              <section className="lyrics-card" aria-label="Letra y acordes">
                {!lyrics.length && (
                  <p className="lyrics-info">
                    Sin letra. Puedes añadirla en Editar.
                  </p>
                )}
                <ChordSheet
                  key={song.id}
                  lyrics={lyrics}
                  chords={displayChords}
                  time={time}
                  onSeek={seek}
                  textSize={textSize}
                  follow={following}
                  onFollowChange={setFollowing}
                />
              </section>
              {showSequence && (
                <aside className="chord-sequence">
                  <h2>Secuencia</h2>
                  <div className="sequence-scroll">
                    {sequenceChords.length ? (
                      sequenceChords.map((c, i) => (
                        <button
                          key={i}
                          className={`sequence-row ${c === activeCue ? "active" : ""}`}
                          data-chord={c.label !== "N" ? c.label : undefined}
                          onClick={() => seek(c.start_ms)}
                        >
                          <strong>{c.label === "N" ? "—" : c.label}</strong>
                          <span>{clock(c.start_ms)}</span>
                          <Play size={15} />
                        </button>
                      ))
                    ) : (
                      <p className="sequence-empty">Sin acordes.</p>
                    )}
                  </div>
                </aside>
              )}
            </div>
          )}
        </>
      )}
      {preview}
      {deleteOpen && (
        <DeleteSongDialog
          title={song.title}
          dirty={dirty}
          onClose={() => setDeleteOpen(false)}
          onConfirm={deleteSong}
        />
      )}
      {showHistory && (
        <RevisionDialog
          song={song}
          onClose={() => setShowHistory(false)}
          onRestored={(saved) => {
            onSaved(saved);
            setShowHistory(false);
            notify("Revisión recuperada.");
          }}
          notify={notify}
        />
      )}
    </div>
  );
}

function RevisionDialog({
  song,
  onClose,
  onRestored,
  notify,
}: {
  song: SongDocument;
  onClose: () => void;
  onRestored: (s: SongDocument) => void;
  notify: (m: string, e?: boolean) => void;
}) {
  const [revisions, setRevisions] = useState<number[]>([]);
  const [preview, setPreview] = useState<SongDocument | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void api
      .revisions(song.id)
      .then(setRevisions)
      .catch((e) => notify(String(e), true));
  }, [song.id]);
  return (
    <div className="modal-backdrop">
      <section
        className="dialog history-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-title"
      >
        <button
          className="dialog-close icon-button"
          aria-label="Cerrar historial"
          onClick={onClose}
        >
          <X size={20} />
        </button>
        <h2 id="history-title">Historial</h2>
        <p>
          Revisión actual: {song.revision}. Recuperar una anterior crea una
          nueva corrección.
        </p>
        <div className="history-list">
          {revisions.map((r) => (
            <button
              key={r}
              className={preview?.revision === r ? "selected" : ""}
              onClick={() => {
                void api
                  .revision(song.id, r)
                  .then(setPreview)
                  .catch((e) => notify(String(e), true));
              }}
            >
              <History size={16} />
              <span>Revisión {r}</span>
              <span>Ver resultado →</span>
            </button>
          ))}
        </div>
        {preview && (
          <div className="history-preview">
            <strong>Revisión {preview.revision}</strong>
            <p>
              {preview.chords.length} intervalos de acordes ·{" "}
              {preview.lyrics.length} segmentos de letra
            </p>
            <p>
              {(preview.edits.chords ?? preview.chords)
                .slice(0, 12)
                .map((c) => c.label)
                .join(" · ") || "Sin acordes"}
            </p>
            <button
              className="button primary"
              disabled={busy || !preview.duration_ms}
              onClick={() => {
                setBusy(true);
                void api
                  .save(song.id, song.revision, {
                    lyrics: preview.edits.lyrics ?? preview.lyrics,
                    chords: preview.edits.chords ?? preview.chords,
                  })
                  .then(onRestored)
                  .catch((e) => notify(String(e), true))
                  .finally(() => setBusy(false));
              }}
            >
              {busy ? (
                <LoaderCircle size={15} className="spin" />
              ) : (
                <Check size={15} />
              )}{" "}
              Recuperar esta revisión
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
