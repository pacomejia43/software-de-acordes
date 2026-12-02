import { useEffect, useRef, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import {
  ArrowDownToLine,
  ArrowLeft,
  Check,
  ChevronDown,
  Clock3,
  Headphones,
  History,
  Info,
  LoaderCircle,
  Music2,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../lib/ipc";
import { activeAt, clock, validateEdits } from "../lib/timeline";
import type {
  ChordSegment,
  LyricSegment,
  Progress,
  SongDocument,
} from "../lib/types";
import { SongEditor } from "./SongEditor";
import { ChordSheet } from "./ChordSheet";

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
  const activeChord = activeAt(chords, time);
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
    <div className="song-workspace">
      <button className="text-button back-link" onClick={onBack}>
        <ArrowLeft size={15} /> Tu biblioteca
      </button>
      <div className="song-heading">
        <div>
          <div className="eyebrow">TU MOMENTO PARA TOCAR</div>
          <h1>{song.title}</h1>
          <div className="song-meta">
            <span>
              <Music2 size={14} />
              {song.source.startsWith("https://") ? "YouTube" : "Archivo local"}
            </span>
            {ready && (
              <span>
                <Clock3 size={14} />
                {clock(song.duration_ms)}
              </span>
            )}
            <span>
              <ShieldCheck size={14} /> Guardado en este equipo
            </span>
            {(song.edits.lyrics || song.edits.chords) && (
              <span className="edited-badge">Editada</span>
            )}
          </div>
        </div>
        <div className="song-heading-actions">
          <button
            className="icon-button"
            aria-label="Historial de revisiones"
            title="Historial de revisiones"
            disabled={!song.revision}
            onClick={() => setShowHistory(true)}
          >
            <History size={19} />
          </button>
          <div className="export-group">
            <button
              className="button"
              onClick={() => void exportSong("txt")}
              disabled={!ready || dirty}
            >
              <ArrowDownToLine size={16} /> Exportar guía
            </button>
            <button
              className="button export-json"
              onClick={() => void exportSong("json")}
              disabled={!ready || dirty}
              title="Exportar todos los datos en JSON"
            >
              JSON
            </button>
          </div>
        </div>
      </div>
      {!!song.warnings.length && (
        <div className="notice warning-notice">
          <Info size={18} />
          <div>
            <strong>Hay detalles para revisar</strong>
            {song.warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        </div>
      )}
      {!ready || busy ? (
        <section className={`analysis-panel ${busy ? "is-analyzing" : ""}`}>
          <div className="analysis-symbol">
            {busy ? (
              <LoaderCircle size={30} className="spin" />
            ) : (
              <Headphones size={30} />
            )}
          </div>
          <div className="analysis-copy">
            <h2>
              {busy
                ? "Encontrando la música en tu canción."
                : "Tu canción ya está aquí."}
            </h2>
            <p>
              {busy
                ? activeJob.message
                : "Analiza el audio para encontrar sus acordes y transcribir la letra."}
            </p>
            {busy ? (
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
            ) : (
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={withLyrics}
                  onChange={(e) => setWithLyrics(e.target.checked)}
                />{" "}
                También transcribir la letra
              </label>
            )}
            {!busy && withLyrics && !modelReady && (
              <button
                className="text-button model-reminder"
                onClick={onSettings}
              >
                Falta un modelo de letra. Instálalo desde Ajustes{" "}
                <ChevronDown size={13} />
              </button>
            )}
          </div>
          {busy ? (
            <button
              className="button"
              onClick={() => {
                void api
                  .cancel(activeJob.job_id)
                  .catch((e) => notify(String(e), true));
              }}
            >
              <X size={15} /> Cancelar
            </button>
          ) : (
            <button
              className="button primary"
              disabled={!!job}
              onClick={() => void onAnalyze(withLyrics)}
            >
              <Sparkles size={17} /> Analizar canción
            </button>
          )}
        </section>
      ) : null}
      {ready && (
        <>
          <section className="player-card">
            <div className="current-chord">
              <span className="eyebrow">ACORDE ACTUAL</span>
              <strong data-testid="current-chord">
                {activeChord?.label && activeChord.label !== "N"
                  ? activeChord.label
                  : "—"}
              </strong>
              <span>
                {activeChord?.label === "N"
                  ? "Sin acorde reconocible"
                  : activeChord?.quality === "minor"
                    ? "Acorde menor"
                    : activeChord?.quality === "major"
                      ? "Acorde mayor"
                      : "Escucha y acompaña"}
              </span>
              <div className="chord-decoration" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
                <i />
              </div>
            </div>
            <div className="player-body">
              <div className="player-topline">
                <span>
                  <Headphones size={15} /> PRACTICA A TU RITMO
                </span>
                <span className="local-playback">
                  <span className="status-dot" /> Audio local
                </span>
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
              <div className="player-bottom">
                <div className="transport">
                  <button
                    className="icon-button"
                    aria-label="Retroceder 10 segundos"
                    disabled={!audioSource}
                    onClick={() => seek(time - 10000)}
                  >
                    <RotateCcw size={18} />
                  </button>
                  <button
                    className="play-button"
                    aria-label={playing ? "Pausar" : "Reproducir"}
                    disabled={!audioSource}
                    onClick={() => void togglePlay()}
                  >
                    {playing ? (
                      <Pause size={21} fill="currentColor" />
                    ) : (
                      <Play size={21} fill="currentColor" />
                    )}
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Avanzar 10 segundos"
                    disabled={!audioSource}
                    onClick={() => seek(time + 10000)}
                  >
                    <RotateCw size={18} />
                  </button>
                  <span className="playback-clock">
                    <strong>{clock(time)}</strong>
                    <span>/ {clock(song.duration_ms)}</span>
                  </span>
                </div>
                <label className="speed-control">
                  <span>Velocidad</span>
                  <select
                    aria-label="Velocidad de reproducción"
                    value={rate}
                    onChange={(e) => setRate(Number(e.target.value))}
                  >
                    <option value={0.75}>0.75×</option>
                    <option value={1}>1×</option>
                    <option value={1.25}>1.25×</option>
                  </select>
                </label>
              </div>
              {audioError && (
                <p className="field-error">
                  No se pudo abrir la copia de reproducción. Vuelve a analizar
                  la canción.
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
          <div className="results-toolbar">
            <div className="results-tabs">
              <button
                className={!editing ? "selected" : ""}
                onClick={() => setEditing(false)}
              >
                <Music2 size={16} /> Acompañamiento
              </button>
              <button
                className={editing ? "selected" : ""}
                disabled={busy}
                onClick={() => setEditing(true)}
              >
                <Pencil size={15} /> Editar resultado{" "}
                {dirty && <i className="unsaved-dot" />}
              </button>
            </div>
            <div className="result-actions">
              {dirty ? (
                <button
                  className="button primary small"
                  disabled={!!validation || saving || busy}
                  onClick={() => void saveChanges()}
                >
                  {saving ? (
                    <LoaderCircle size={15} className="spin" />
                  ) : (
                    <Save size={15} />
                  )}{" "}
                  Guardar cambios
                </button>
              ) : (
                <button
                  className="text-button"
                  disabled={!!job}
                  onClick={() => void onAnalyze(withLyrics)}
                >
                  <RotateCcw size={14} /> Volver a analizar
                </button>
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
            <div className="results-grid">
              <section className="lyrics-card">
                <div className="card-heading">
                  <div>
                    <span className="eyebrow">SIGUE LA CANCIÓN</span>
                    <h2>Letra y acordes</h2>
                  </div>
                  <span className="muted-caption">
                    Pulsa un acorde para escucharlo
                  </span>
                </div>
                {!lyrics.length && (
                  <div className="lyrics-info">
                    <Info size={16} />
                    <p>
                      No hay letra transcrita. Puedes acompañar la canción con
                      la secuencia de acordes o añadir la letra en el editor.
                    </p>
                  </div>
                )}
                <ChordSheet
                  lyrics={lyrics}
                  chords={chords}
                  time={time}
                  onSeek={seek}
                />
              </section>
              <aside className="chord-sequence">
                <div className="card-heading">
                  <div>
                    <span className="eyebrow">LA ARMONÍA, PASO A PASO</span>
                    <h2>Secuencia</h2>
                  </div>
                  <span className="counter-pill">
                    {chords.filter((c) => c.label !== "N").length}
                  </span>
                </div>
                <div className="sequence-scroll">
                  {chords.length ? (
                    chords.map((c, i) => (
                      <button
                        key={i}
                        className={`sequence-row ${c === activeChord ? "active" : ""} ${c.label === "N" ? "no-chord" : ""}`}
                        onClick={() => seek(c.start_ms)}
                      >
                        <span className="sequence-index">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <strong>{c.label === "N" ? "—" : c.label}</strong>
                        <span>
                          {clock(c.start_ms)}
                          <small>
                            {clock(c.end_ms - c.start_ms)} de duración
                          </small>
                        </span>
                        {c === activeChord && playing ? (
                          <span className="equalizer">
                            <i />
                            <i />
                            <i />
                          </span>
                        ) : (
                          <Play size={12} />
                        )}
                      </button>
                    ))
                  ) : (
                    <div className="sequence-empty">
                      No se detectaron acordes. Puedes añadirlos en el editor.
                    </div>
                  )}
                </div>
              </aside>
            </div>
          )}
          <div className="result-footnote">
            <Info size={14} />
            <span>
              Detección experimental de acordes mayores y menores. Las
              posiciones sobre la letra son aproximadas y se pueden ajustar en
              el editor. Revisa la armonía y la letra antes de usarlas.
            </span>
          </div>
        </>
      )}
      {showHistory && (
        <RevisionDialog
          song={song}
          onClose={() => setShowHistory(false)}
          onRestored={(saved) => {
            onSaved(saved);
            setShowHistory(false);
            notify("La revisión se recuperó como una nueva corrección.");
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
        <span className="eyebrow">TUS CAMBIOS SE CONSERVAN</span>
        <h2 id="history-title">Historial de la canción</h2>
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
