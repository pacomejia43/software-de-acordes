import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileAudio,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { Note, Role, SharedSong } from "../shared/model";
import { api, newId } from "./api";
import { loadAudio, removeAudio, saveAudio } from "./audioStore";
import { NoteDialog, type NoteDraft } from "./NoteDialog";
import { usePref } from "./prefs";
import { ROLE_CONFIG } from "./roles";
import { Sheet, type ChordMode } from "./Sheet";
import { usePlayer } from "./usePlayer";
import { clock } from "../../src/lib/timeline";

const MODES: ChordMode[] = ["full", "bass", "none"];
const MODE_LABEL: Record<ChordMode, string> = {
  full: "Acordes",
  bass: "Bajo",
  none: "Sin acordes",
};

export function SongView({
  id,
  role,
  neighbors,
  onBack,
  onGo,
}: {
  id: string;
  role: Role;
  neighbors: { prev: string | null; next: string | null; label: string | null };
  onBack: () => void;
  onGo: (id: string) => void;
}) {
  const [song, setSong] = useState<SharedSong | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, n] = await Promise.all([api.song(id), api.notes(id)]);
      setSong(s);
      setNotes(n);
      setError(null);
      setStale(false);
    } catch (e) {
      setStale(true);
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    setSong(null);
    setNotes([]);
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void api.notes(id).then(setNotes, () => setStale(true));
    }, 15000);
    return () => clearInterval(timer);
  }, [id, load]);

  if (!song)
    return (
      <main className="screen">
        <header className="bar-top">
          <button onClick={onBack} aria-label="Volver">
            <ArrowLeft size={20} />
          </button>
          <h1>{error ? "Sin datos" : "Cargando…"}</h1>
        </header>
        {error && (
          <div className="center">
            <p className="error">{error}</p>
            <button className="primary" onClick={() => void load()}>
              Reintentar
            </button>
          </div>
        )}
      </main>
    );
  return (
    <Loaded
      key={song.id}
      song={song}
      notes={notes}
      setNotes={setNotes}
      stale={stale}
      role={role}
      neighbors={neighbors}
      onBack={onBack}
      onGo={onGo}
      onRefresh={load}
    />
  );
}

function Loaded({
  song,
  notes,
  setNotes,
  stale,
  role,
  neighbors,
  onBack,
  onGo,
  onRefresh,
}: {
  song: SharedSong;
  notes: Note[];
  setNotes: (fn: (n: Note[]) => Note[]) => void;
  stale: boolean;
  role: Role;
  neighbors: { prev: string | null; next: string | null; label: string | null };
  onBack: () => void;
  onGo: (id: string) => void;
  onRefresh: () => void;
}) {
  const config = ROLE_CONFIG[role];
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioName, setAudioName] = useState<string | null>(null);
  const player = usePlayer(song.duration_ms, audioUrl);
  const [shiftPref, setShiftPref] = usePref(`visor.shift.${song.id}`, 0);
  const [size, setSize] = usePref("visor.size", 20);
  const [modePref, setModePref] = usePref<ChordMode | null>("visor.mode", null);
  const [follow, setFollow] = useState(true);
  const [stage, setStage] = useState(false);
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const mode = modePref ?? config.chords;
  const shift = song.practice.transpose - song.practice.capo + shiftPref;

  // Each device keeps its own audio copy; without one the song plays silent.
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    loadAudio(song.id)
      .then((blob) => {
        if (cancelled || !blob) return;
        url = URL.createObjectURL(blob);
        setAudioUrl(url);
        setAudioName("Audio en este dispositivo");
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [song.id]);

  // Keep the screen on while playing live.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const acquire = () =>
      navigator.wakeLock?.request("screen").then(
        (l) => {
          lock = l;
        },
        () => undefined,
      );
    void acquire();
    const again = () => document.visibilityState === "visible" && void acquire();
    document.addEventListener("visibilitychange", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      void lock?.release();
    };
  }, []);

  const pickAudio = async (file: File | undefined) => {
    if (!file) return;
    try {
      await saveAudio(song.id, file);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioUrl(URL.createObjectURL(file));
      setAudioName(file.name);
    } catch {
      setNoteError("No se pudo guardar el audio en este dispositivo.");
    }
  };
  const dropAudio = async () => {
    await removeAudio(song.id).catch(() => undefined);
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(null);
    setAudioName(null);
  };

  const save = async (value: NoteDraft) => {
    setBusy(true);
    setNoteError(null);
    try {
      if (value.existing) {
        const updated = await api.editNote({
          ...value.existing,
          kind: value.kind,
          text: value.text,
          shared: value.shared,
        });
        setNotes((all) => all.map((n) => (n.id === updated.id ? updated : n)));
      } else {
        const created = await api.addNote(song.id, {
          id: newId(),
          role,
          kind: value.kind,
          text: value.text,
          at_ms: value.at_ms,
          shared: value.shared,
        });
        setNotes((all) => [...all, created]);
      }
      setDraft(null);
    } catch (e) {
      setNoteError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!draft?.existing) return;
    setBusy(true);
    try {
      await api.deleteNote(draft.existing);
      const gone = draft.existing.id;
      setNotes((all) => all.filter((n) => n.id !== gone));
      setDraft(null);
    } catch (e) {
      setNoteError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sheetNotes = useMemo(() => notes, [notes]);

  return (
    <main className={`screen song ${stage ? "stage" : ""}`}>
      <header className="bar-top">
        <button onClick={onBack} aria-label="Volver">
          <ArrowLeft size={20} />
        </button>
        <h1>{song.title}</h1>
        <span className="role-badge">
          {config.emoji} {config.label}
        </span>
        <button
          onClick={() => setStage(!stage)}
          aria-label={stage ? "Salir del modo escenario" : "Modo escenario"}
        >
          {stage ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
        </button>
      </header>
      {stale && (
        <button className="banner" onClick={onRefresh}>
          <RefreshCw size={14} /> Sin conexión: mostrando la última copia guardada. Tocar para reintentar.
        </button>
      )}
      <Sheet
        song={song}
        shift={shift}
        mode={mode}
        bars={config.bars}
        notes={sheetNotes}
        role={role}
        time={player.time}
        follow={follow}
        textSize={size}
        onFollowChange={setFollow}
        onSeek={(ms) => {
          player.seek(ms);
          setFollow(true);
        }}
        onAddNote={(at) => {
          setNoteError(null);
          setDraft({
            kind: config.kinds.includes("corte") ? "corte" : "nota",
            text: "",
            shared: true,
            at_ms: at,
          });
        }}
        onEditNote={(n) => {
          setNoteError(null);
          setDraft({ kind: n.kind, text: n.text, shared: n.shared, at_ms: n.at_ms, existing: n });
        }}
      />
      <footer className="controls">
        <div className="transport">
          <button
            className="play"
            onClick={player.toggle}
            aria-label={player.playing ? "Pausar" : "Reproducir"}
          >
            {player.playing ? <Pause size={22} /> : <Play size={22} />}
          </button>
          <input
            type="range"
            min={0}
            max={song.duration_ms}
            value={Math.round(player.time)}
            aria-label="Posición"
            onChange={(e) => player.seek(Number(e.target.value))}
          />
          <span className="clock">
            {clock(player.time)} / {clock(song.duration_ms)}
          </span>
        </div>
        <div className="tools">
          <div className="group" aria-label="Tono">
            <button onClick={() => setShiftPref(shiftPref - 1)} aria-label="Bajar medio tono">
              <Minus size={16} />
            </button>
            <span>Tono {shiftPref > 0 ? `+${shiftPref}` : shiftPref}</span>
            <button onClick={() => setShiftPref(shiftPref + 1)} aria-label="Subir medio tono">
              <Plus size={16} />
            </button>
          </div>
          <div className="group" aria-label="Tamaño">
            <button onClick={() => setSize(Math.max(14, size - 2))} aria-label="Letra más pequeña">
              A−
            </button>
            <button onClick={() => setSize(Math.min(44, size + 2))} aria-label="Letra más grande">
              A+
            </button>
          </div>
          <button
            onClick={() =>
              setModePref(MODES[(MODES.indexOf(mode) + 1) % MODES.length])
            }
          >
            <Eye size={16} /> {MODE_LABEL[mode]}
          </button>
          <button className={follow ? "on" : ""} onClick={() => setFollow(!follow)}>
            Seguir
          </button>
          {audioName ? (
            <button onClick={() => void dropAudio()} title={audioName}>
              <Trash2 size={16} /> Quitar audio
            </button>
          ) : (
            <button onClick={() => fileInput.current?.click()}>
              <FileAudio size={16} /> Cargar audio
            </button>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="audio/*"
            hidden
            onChange={(e) => {
              void pickAudio(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {neighbors.label && (
            <div className="group" aria-label={neighbors.label}>
              <button
                disabled={!neighbors.prev}
                onClick={() => neighbors.prev && onGo(neighbors.prev)}
                aria-label="Canción anterior"
              >
                <ChevronLeft size={18} />
              </button>
              <span>{neighbors.label}</span>
              <button
                disabled={!neighbors.next}
                onClick={() => neighbors.next && onGo(neighbors.next)}
                aria-label="Canción siguiente"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          )}
        </div>
        {!audioName && (
          <p className="hint">Sin audio en este dispositivo: se sigue la hoja en silencio.</p>
        )}
        {noteError && !draft && <p className="error">{noteError}</p>}
      </footer>
      {draft && (
        <NoteDialog
          role={role}
          draft={draft}
          busy={busy}
          error={noteError}
          onSave={(v) => void save(v)}
          onDelete={() => void remove()}
          onClose={() => setDraft(null)}
        />
      )}
    </main>
  );
}
