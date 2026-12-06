import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { save } from "@tauri-apps/plugin-dialog";
import {
  ArrowDownToLine,
  ArrowLeft,
  ListPlus,
  Check,
  History,
  LoaderCircle,
  Lock,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  X,
  Minus,
  Plus,
  Trash2,
  Upload,
  Undo2,
  MousePointer2,
  Mic,
  MicOff,
} from "lucide-react";
import { api } from "../lib/ipc";
import { MAX_SHIFT, formatTone } from "../lib/tone";
import { activeAt, clock, validateEdits } from "../lib/timeline";
import { alignLyrics } from "../lib/chordSheet";
import { formatTime, parseTime } from "../lib/timeText";
import { chordRepresentatives, readableChords } from "../lib/chordDisplay";
import type {
  ChordSegment,
  LyricSegment,
  Progress,
  SongDocument,
  StemTrack,
  StemName,
} from "../lib/types";
import { TitleEditor } from "./TitleEditor";
import { applyLyricText, lyricsToText } from "../lib/lyricText";
import { ChordSheet, type ChordSheetEdit } from "./ChordSheet";
import { Teleprompter } from "./Teleprompter";
import {
  deleteChord,
  editableChords,
  insertChord,
  rebindChord,
  retimeChord,
  replaceChord,
} from "../lib/chordEdit";
import { SongChordDiagrams } from "./SongChordDiagrams";
import { DeleteSongDialog } from "./DeleteSongDialog";
import { useChordPreview } from "./useChordPreview";
import { usePracticeSettings } from "./usePracticeSettings";
import { usePracticeTransport } from "./usePracticeTransport";
import { useStemMixer } from "./useStemMixer";
import { PracticeTools } from "./PracticeTools";
import { transposeLabel } from "../lib/transpose";
import { SECTION_KINDS, insertSection } from "../lib/sections";
import { beatGrid } from "../lib/practiceTiming";
import { findGuitarChord } from "../lib/guitarChords";
import { auditionRange } from "../lib/practice";

interface Props {
  song: SongDocument;
  job: Progress | null;
  modelReady: boolean;
  onAnalyze: () => Promise<void>;
  onSaved: (song: SongDocument) => void;
  onDirty: (dirty: boolean) => void;
  notify: (message: string, error?: boolean) => void;
  onSettings: () => void;
  onBack: () => void;
  onOpenChords: (label?: string) => void;
  onDelete: () => Promise<void>;
  onPrepareStems: () => Promise<void>;
  onRename: (title: string) => Promise<void>;
  renaming: boolean;
  onRenaming: (value: boolean) => void;
  onMenu: (x: number, y: number) => void;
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
  onPrepareStems,
  onRename,
  renaming: renamingTitle,
  onRenaming: setRenamingTitle,
  onMenu,
}: Props) {
  const [lyrics, setLyrics] = useState<LyricSegment[]>(
    song.edits.lyrics ?? song.lyrics,
  );
  const [chords, setChords] = useState<ChordSegment[]>(
    song.edits.chords ?? song.chords,
  );
  type View = "prompter" | "edit";
  const [view, setViewState] = useState<View>(() => {
    try {
      return localStorage.getItem("mis-acordes.view") === "edit"
        ? "edit"
        : "prompter";
    } catch {
      return "prompter";
    }
  });
  const setView = (next: View) => {
    setViewState(next);
    setSelectedChord(null);
    try {
      localStorage.setItem("mis-acordes.view", next);
    } catch {
      /* the preference is optional */
    }
  };
  const [lyricDialog, setLyricDialog] = useState(false);
  const [sectionDialog, setSectionDialog] = useState(false);
  const locked = !!song.locked;
  const keyShift = song.key_shift ?? 0;
  const [selectedChord, setSelectedChord] = useState<ChordSegment | null>(null);
  const chordHistory = useRef<
    { lyrics: LyricSegment[]; chords: ChordSegment[] }[]
  >([]);
  const reselect = useRef<{ label: string; start_ms: number } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audioSource, setAudioSource] = useState<string | null>(null);
  const [audioError, setAudioError] = useState(false);
  const [rate, setRate] = useState(1);
  const [showHistory, setShowHistory] = useState(false);
  const [showSequence, setShowSequence] = useState(false);
  const [textSize, setTextSize] = useState(20);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [auditionLoop, setAuditionLoop] = useState<{
    start_ms: number;
    end_ms: number;
  } | null>(null);
  const practice = usePracticeSettings(song, onSaved);
  const [voiceOff, setVoiceOff] = useState(false);
  // El audio se transpone con un pequeño retraso para no procesar cada clic.
  const [audioShift, setAudioShift] = useState(practice.settings.transpose);
  const [shiftBusy, setShiftBusy] = useState(false);
  const resume = useRef<{ time: number; play: boolean } | null>(null);
  const sourceKey = `${song.id}|${song.audio_path}|${String(song.analysis.run_id)}`;
  const lastSourceKey = useRef("");
  useEffect(() => {
    const id = setTimeout(
      () => setAudioShift(practice.settings.transpose),
      700,
    );
    return () => clearTimeout(id);
  }, [practice.settings.transpose]);
  const [barMode, setBarMode] = useState<"waves" | "beats">("waves");
  const [exportFormat, setExportFormat] = useState<
    "txt" | "json" | "pdf" | "chordpro"
  >("txt");
  const [tracksRequested, setTracksRequested] = useState(false);
  const [tracks, setTracks] = useState<StemTrack[]>([]);
  const [tracksLoading, setTracksLoading] = useState(false);
  const [tracksError, setTracksError] = useState("");
  const [mixerEnabled, setMixerEnabled] = useState(false);
  const [stemGains, setStemGains] = useState<Record<StemName, number>>({
    vocals: 1,
    bass: 1,
    drums: 1,
    other: 1,
  });
  const {
    bindings: previewBindings,
    preview,
    dismiss: dismissPreview,
  } = useChordPreview();
  useEffect(dismissPreview, [dismissPreview, view, song.id, song.revision]);
  const audio = useRef<HTMLAudioElement>(null);
  const playbackSettings = auditionLoop
    ? {
        ...practice.settings,
        loop_enabled: true,
        loop_start_ms: auditionLoop.start_ms,
        loop_end_ms: auditionLoop.end_ms,
      }
    : practice.settings;
  const transport = usePracticeTransport(
    audio,
    playbackSettings,
    song.duration_ms,
  );
  const mixerFailure = useCallback((message: string) => {
    setTracksError(message);
    setMixerEnabled(false);
    setTracks([]);
    setVoiceOff(false);
    setStemGains((current) => ({ ...current, vocals: 1 }));
  }, []);
  const mixer = useStemMixer(
    audio,
    tracks,
    mixerEnabled,
    stemGains,
    mixerFailure,
  );
  const separation = song.analysis.separation as
    | {
        cache_key?: string;
        report_sha256?: string;
        practice?: { cache_key?: string; preparation_id?: string };
      }
    | undefined;
  const cacheKey =
    separation?.practice?.cache_key ??
    (separation?.report_sha256 ? separation.cache_key : undefined);
  useEffect(() => {
    let alive = true;
    setMixerEnabled(false);
    setTracks([]);
    setTracksError("");
    if (!tracksRequested || !cacheKey) {
      setTracksLoading(false);
      return;
    }
    setTracksLoading(true);
    void api
      .stemTracks(song.id, audioShift + keyShift)
      .then((next) => {
        if (alive) setTracks(next);
      })
      .catch((error) => {
        if (alive) setTracksError(String(error));
      })
      .finally(() => {
        if (alive) setTracksLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [
    tracksRequested,
    song.id,
    song.audio_path,
    cacheKey,
    separation?.practice?.preparation_id,
    song.analysis.run_id,
    audioShift,
    keyShift,
  ]);
  useEffect(() => {
    if (voiceOff && tracks.length === 4) setMixerEnabled(true);
  }, [voiceOff, tracks]);
  useLayoutEffect(
    () => onDirty(dirty || practice.pending),
    [dirty, practice.pending, onDirty],
  );
  const activeJob = job?.song_id === song.id ? job : null;
  const busy = !!activeJob;
  const ready = !!song.audio_path;
  useEffect(() => {
    setLyrics(song.edits.lyrics ?? song.lyrics);
    setChords(song.edits.chords ?? song.chords);
    chordHistory.current = [];
    setSelectedChord(null);
    setDirty(false);
  }, [song.id, song.revision]); // A revision changes only after a durable save.
  useEffect(() => {
    let alive = true;
    const shiftOnly = lastSourceKey.current === sourceKey;
    lastSourceKey.current = sourceKey;
    if (!shiftOnly) {
      setAudioError(false);
      setTime(0);
      setPlaying(false);
      setVoiceOff(false);
      setStemGains({ vocals: 1, bass: 1, drums: 1, other: 1 });
    }
    setShiftBusy(audioShift !== 0 || shiftOnly);
    void api
      .audio(song.id, audioShift + keyShift)
      .then((src) => {
        if (!alive) return;
        const element = audio.current;
        if (shiftOnly && element)
          resume.current = {
            time: element.currentTime,
            play: !element.paused && !voiceOff,
          };
        setAudioSource(src);
      })
      .catch((e) => {
        if (!alive) return;
        if (!shiftOnly) setAudioError(true);
        notify(String(e), true);
      })
      .finally(() => {
        if (alive) setShiftBusy(false);
      });
    return () => {
      alive = false;
    };
  }, [sourceKey, audioShift, keyShift]);
  useEffect(() => {
    if (audio.current) audio.current.playbackRate = rate;
  }, [rate]);
  const markDirty = () => {
    setDirty(true);
  };
  // Direct chord editing works on the reading view of the stored chords.
  const editBase = useMemo(() => editableChords(chords), [chords]);
  const commitChords = (next: ChordSegment[] | null, failure?: string) => {
    if (!next) {
      notify(failure ?? "No se pudo hacer ese cambio.", true);
      return;
    }
    chordHistory.current = [
      ...chordHistory.current.slice(-49),
      { lyrics, chords },
    ];
    setChords(next);
    setSelectedChord(null);
    markDirty();
  };
  const undoChords = () => {
    const previous = chordHistory.current.pop();
    if (!previous) return;
    setLyrics(previous.lyrics);
    setChords(previous.chords);
    setSelectedChord(null);
    markDirty();
  };
  const sheetEdit: ChordSheetEdit = {
    selected: selectedChord,
    onSelect: setSelectedChord,
    onReplace: (cue, label) => {
      const index = editBase.indexOf(cue);
      if (index >= 0) commitChords(replaceChord(editBase, index, label));
    },
    onDelete: (cue) => {
      const index = editBase.indexOf(cue);
      if (index >= 0) commitChords(deleteChord(editBase, index));
    },
    // Arrastrar solo cambia la sílaba: el segundo del acorde no se mueve.
    onMove: (cue, target) => {
      const index = editBase.indexOf(cue);
      if (index < 0) return;
      commitChords(
        rebindChord(editBase, index, {
          lyric_index: target.lyric_index,
          char_index: target.char_index,
        }),
      );
    },
    onAdd: (target, label, start_ms) =>
      commitChords(
        insertChord(
          editBase,
          start_ms,
          label,
          { lyric_index: target.lyric_index, char_index: target.char_index },
          song.duration_ms,
        ),
        "No hay espacio para añadir un acorde en ese segundo.",
      ),
  };
  // Cambiar el segundo de un acorde mantiene su sílaba y lo deja seleccionado.
  const retimeSelected = (ms: number) => {
    if (!selectedChord) return;
    const index = editBase.indexOf(selectedChord);
    if (index < 0) return;
    const at = Math.max(0, Math.min(song.duration_ms - 1, Math.round(ms)));
    const next = retimeChord(editBase, index, at, song.duration_ms);
    if (!next) {
      notify("No hay espacio para el acorde en ese segundo.", true);
      return;
    }
    chordHistory.current = [
      ...chordHistory.current.slice(-49),
      { lyrics, chords },
    ];
    reselect.current = { label: selectedChord.label, start_ms: at };
    setChords(next);
    markDirty();
  };
  useEffect(() => {
    const wanted = reselect.current;
    if (!wanted) return;
    reselect.current = null;
    setSelectedChord(
      editBase.find(
        (c) => c.label === wanted.label && c.start_ms === wanted.start_ms,
      ) ?? null,
    );
  }, [editBase]);
  const viewChords = useMemo(() => {
    const shift = practice.settings.transpose - practice.settings.capo;
    if (!shift && !practice.settings.prefer_flats) return chords;
    return chords.map((c) => ({
      ...c,
      label: transposeLabel(c.label, shift, practice.settings.prefer_flats),
      root: c.root === null ? null : (c.root + shift + 120) % 12,
    }));
  }, [
    chords,
    practice.settings.transpose,
    practice.settings.capo,
    practice.settings.prefer_flats,
  ]);
  // En «Editar letra y acordes» los acordes se ven en el tono original (sin
  // transportar), así que sus diagramas también.
  const diagramChords = useMemo(() => {
    if (view !== "edit") return viewChords;
    const flats = practice.settings.prefer_flats;
    return chords.map((c) => ({
      ...c,
      label: transposeLabel(c.label, 0, flats),
    }));
  }, [view, viewChords, chords, practice.settings.prefer_flats]);
  const displayChords = useMemo(() => readableChords(viewChords), [viewChords]);
  const pulseLines = useMemo(
    () => beatGrid(practice.settings, song.duration_ms),
    [practice.settings, song.duration_ms],
  );
  const representatives = useMemo(
    () => chordRepresentatives(displayChords),
    [displayChords],
  );
  const sequenceChords = useMemo(
    () => displayChords.filter((c) => representatives.get(c) === c),
    [displayChords, representatives],
  );
  // La letra se ve atada a los acordes: cada sílaba con acorde cae en su segundo.
  const alignedLyrics = useMemo(
    () => alignLyrics(lyrics, sequenceChords),
    [lyrics, sequenceChords],
  );
  const activeChord = activeAt(displayChords, time);
  const diagramActive =
    view === "edit"
      ? transposeLabel(
          selectedChord?.label ?? "",
          0,
          practice.settings.prefer_flats,
        ) || undefined
      : activeChord?.label;
  const nextChord = sequenceChords.find(
    (c) => c.start_ms > time && c.label !== "N",
  );
  const activeCue = activeChord && representatives.get(activeChord);
  const waveform = Array.isArray(song.analysis.waveform)
    ? (song.analysis.waveform as number[])
    : [];
  const validation = validateEdits(song.duration_ms, lyrics, chords);
  // Posición real del audio (no la del último cuadro pintado).
  const playerMs = () =>
    audio.current ? audio.current.currentTime * 1000 : time;
  const seek = (ms: number) => {
    setAuditionLoop(null);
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
        if (practice.settings.metronome_enabled) transport.resumeMetronome();
        await audio.current.play();
      } catch (e) {
        notify(`No se pudo reproducir el audio: ${String(e)}`, true);
      }
    }
  };
  const shiftBy = (delta: number) => {
    if (locked) {
      notify("La pista está bloqueada. Quita el candado.", true);
      return;
    }
    const transpose = Math.max(
      -MAX_SHIFT - keyShift,
      Math.min(MAX_SHIFT - keyShift, practice.settings.transpose + delta),
    );
    if (transpose === practice.settings.transpose) return;
    changePractice({ ...practice.settings, transpose });
    void practice.save().catch((e) => notify(String(e), true));
  };
  const resetShift = () => {
    if (locked || !practice.settings.transpose) return;
    changePractice({ ...practice.settings, transpose: 0 });
    void practice.save().catch((e) => notify(String(e), true));
  };
  const toggleFlats = () => {
    if (locked) {
      notify("La pista está bloqueada. Quita el candado.", true);
      return;
    }
    changePractice({
      ...practice.settings,
      prefer_flats: !practice.settings.prefer_flats,
    });
    void practice.save().catch((e) => notify(String(e), true));
  };
  const rebaseKey = async () => {
    if (dirty || practice.pending) {
      notify("Guarda los cambios pendientes antes de fijar el tono.", true);
      return;
    }
    try {
      const saved = await api.rebaseKey(song.id, song.revision);
      setAudioShift(0);
      onSaved(saved);
      notify("Listo: el tono nuevo es ahora el tono original.");
    } catch (e) {
      notify(String(e), true);
    }
  };
  const toggleVoice = async () => {
    if (voiceOff) {
      setVoiceOff(false);
      setStemGains((current) => ({ ...current, vocals: 1 }));
      return;
    }
    if (dirty) {
      notify("Guarda las correcciones antes de separar la voz.", true);
      return;
    }
    setVoiceOff(true);
    setStemGains((current) => ({ ...current, vocals: 0 }));
    setTracksRequested(true);
    if (!cacheKey) {
      try {
        setTracksError("");
        notify("Separando la voz: tarda unos minutos, solo la primera vez.");
        await onPrepareStems();
      } catch (e) {
        setVoiceOff(false);
        setStemGains((current) => ({ ...current, vocals: 1 }));
        notify(String(e), true);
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
      notify("Tus correcciones quedaron guardadas.");
    } catch (e) {
      notify(String(e), true);
    } finally {
      setSaving(false);
    }
  };
  const exportSong = async (format: "txt" | "json" | "pdf" | "chordpro") => {
    if (practice.pending) {
      notify("Guarda la práctica antes de exportar.", true);
      return;
    }
    try {
      const name = song.title.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_");
      const path = await save({
        title: "Exportar canción",
        defaultPath: `${name}.${format}`,
        filters: [
          {
            name:
              format === "txt"
                ? "Guía de acordes"
                : format === "json"
                  ? "Proyecto JSON"
                  : format === "pdf"
                    ? "PDF"
                    : "ChordPro",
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
  const publishSong = async () => {
    if (practice.pending) {
      notify("Guarda la práctica antes de publicar.", true);
      return;
    }
    try {
      notify(await api.publish(song.id));
    } catch (e) {
      notify(String(e), true);
    }
  };
  const changePractice = (next: typeof practice.settings) => {
    if (
      locked &&
      (next.transpose !== practice.settings.transpose ||
        next.capo !== practice.settings.capo ||
        next.prefer_flats !== practice.settings.prefer_flats ||
        JSON.stringify(next.notes) !== JSON.stringify(practice.settings.notes))
    ) {
      notify("La pista está bloqueada. Quita el candado.", true);
      return;
    }
    if (
      next.loop_enabled !== practice.settings.loop_enabled ||
      next.loop_start_ms !== practice.settings.loop_start_ms ||
      next.loop_end_ms !== practice.settings.loop_end_ms
    )
      setAuditionLoop(null);
    if (next.metronome_enabled) transport.resumeMetronome();
    practice.change(next);
  };
  const audition = (index: number) => {
    const chord = chords[index];
    if (!chord || !audio.current) return;
    const range = auditionRange(chord, song.duration_ms);
    if (!range) {
      notify("El audio es demasiado corto para repetir este tramo.", true);
      return;
    }
    seek(range.start_ms);
    setAuditionLoop(range);
    if (practice.settings.metronome_enabled) transport.resumeMetronome();
    void audio.current.play().catch((error) => notify(String(error), true));
  };
  const correctChord = async (index: number, label: string) => {
    if (dirty)
      throw new Error(
        "Guarda los cambios del editor antes de corregir otro acorde.",
      );
    const symbol = label.trim();
    if (!symbol) throw new Error("Escribe un acorde.");
    const known = findGuitarChord(symbol);
    const next = chords.map((c, i) =>
      i === index
        ? {
            ...c,
            label: symbol,
            root: known?.root ?? null,
            quality: known?.quality ?? null,
            score: 1,
            evidence_kind: "manual",
            engine_version: "manual",
          }
        : c,
    );
    const saved = await api.save(song.id, song.revision, {
      lyrics: song.edits.lyrics,
      chords: next,
    });
    onSaved(saved);
    notify("Acorde corregido.");
  };
  const seekSection = (time: number) => {
    if (practice.settings.loop_enabled)
      changePractice({ ...practice.settings, loop_enabled: false });
    seek(time);
  };
  return (
    <div
      className="song-workspace"
      {...(view === "edit" ? {} : previewBindings)}
    >
      <div className="song-heading">
        <button
          className="icon-button"
          aria-label="Tu biblioteca"
          title="Volver"
          onClick={onBack}
        >
          <ArrowLeft size={21} />
        </button>
        {renamingTitle ? (
          <h1>
            <TitleEditor
              title={song.title}
              onCancel={() => setRenamingTitle(false)}
              onCommit={(title) => {
                setRenamingTitle(false);
                void onRename(title);
              }}
            />
          </h1>
        ) : (
          <h1
            title={`${song.title} (doble clic para renombrar)`}
            className="renaming-title"
            onContextMenu={(e) => {
              e.preventDefault();
              onMenu(e.clientX, e.clientY);
            }}
            onDoubleClick={() =>
              locked
                ? notify("La pista está bloqueada. Quita el candado.", true)
                : setRenamingTitle(true)
            }
          >
            {locked && <Lock size={18} className="heading-lock" />} {song.title}
          </h1>
        )}
        <div className="song-heading-actions">
          <button
            className="button"
            aria-label={ready ? "Volver a analizar" : "Analizar canción"}
            disabled={!!job || dirty || locked}
            onClick={() => {
              void (async () => {
                await onAnalyze();
              })().catch((e) => notify(String(e), true));
            }}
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
              <select
                className="text-input export-format"
                aria-label="Formato de exportación"
                value={exportFormat}
                onChange={(e) =>
                  setExportFormat(e.target.value as typeof exportFormat)
                }
              >
                <option value="txt">TXT</option>
                <option value="pdf">PDF</option>
                <option value="chordpro">ChordPro</option>
                <option value="json">JSON</option>
              </select>
              <button
                className="button"
                onClick={() => void exportSong(exportFormat)}
                disabled={dirty}
              >
                <ArrowDownToLine size={18} /> Exportar{" "}
                {exportFormat === "chordpro"
                  ? "ChordPro"
                  : exportFormat.toUpperCase()}
              </button>
              <button
                className="button"
                onClick={() => void publishSong()}
                disabled={dirty}
                title="Enviar letra y acordes al visor de la banda"
              >
                <Upload size={18} /> Publicar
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
            disabled={busy || saving || locked}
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
              <p>Pulsa Analizar para obtener los acordes y la letra.</p>
            )}
            {!busy && !modelReady && (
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
              aria-label="Ver diagrama del siguiente acorde"
              data-chord={nextChord?.label}
              disabled={!nextChord}
              onClick={() => nextChord && onOpenChords(nextChord.label)}
            >
              <span>Siguiente</span>
              <strong data-testid="next-chord">
                {nextChord?.label ?? "—"}
              </strong>
              <small>
                Ahora:{" "}
                <b data-testid="current-chord">
                  {activeChord?.label && activeChord.label !== "N"
                    ? activeChord.label
                    : "—"}
                </b>
              </small>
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
              <div
                className="waveform"
                data-mode={barMode}
                onDoubleClick={() =>
                  setBarMode(barMode === "waves" ? "beats" : "waves")
                }
              >
                <button
                  type="button"
                  className="bar-mode"
                  aria-label={
                    barMode === "waves"
                      ? "Cambiar a conteo de compases"
                      : "Cambiar a ondas de la canción"
                  }
                  title={
                    barMode === "waves"
                      ? "Ver compases (también con doble clic)"
                      : "Ver ondas (también con doble clic)"
                  }
                  onDoubleClick={(e) => e.stopPropagation()}
                  onClick={() =>
                    setBarMode(barMode === "waves" ? "beats" : "waves")
                  }
                >
                  {barMode === "waves" ? "Ondas" : "Compases"}
                </button>
                <svg
                  viewBox="0 0 1000 86"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  {barMode === "beats" ? null : waveform.length ? (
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
                {barMode === "beats" && pulseLines.length === 0 && (
                  <span className="bar-empty">
                    Define los BPM en Práctica para ver los compases.
                  </span>
                )}
                {barMode === "beats" && pulseLines.length > 0 && (
                  <svg
                    viewBox="0 0 1000 86"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="beat-grid"
                  >
                    {pulseLines.map((pulse) => (
                      <line
                        key={pulse.time_ms}
                        data-beat={pulse.accent ? "bar" : "pulse"}
                        x1={(pulse.time_ms / song.duration_ms) * 1000}
                        x2={(pulse.time_ms / song.duration_ms) * 1000}
                        y1="0"
                        y2="86"
                        stroke={pulse.accent ? "#245bb5" : "#7d93b6"}
                        strokeOpacity={pulse.accent ? 0.75 : 0.35}
                        strokeWidth={pulse.accent ? 2 : 1}
                      />
                    ))}
                  </svg>
                )}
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
                {selectedChord && selectedChord.label !== "N" && (
                  <div
                    className="chord-marker"
                    data-testid="chord-marker"
                    data-label={`${selectedChord.label} · ${formatTime(selectedChord.start_ms)}`}
                    style={{
                      left: `${(selectedChord.start_ms / song.duration_ms) * 100}%`,
                    }}
                  />
                )}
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
              <div className="tone-row">
                <div
                  className="transpose-control"
                  role="group"
                  aria-label="Tono de la canción"
                >
                  <button
                    type="button"
                    aria-label="Bajar un tono"
                    title="Bajar 1 tono (2 semitonos)"
                    onClick={() => shiftBy(-2)}
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    aria-label="Bajar medio tono"
                    title="Bajar ½ tono (1 semitono)"
                    onClick={() => shiftBy(-1)}
                  >
                    −½
                  </button>
                  <button
                    type="button"
                    className="transpose-value"
                    data-testid="transpose-value"
                    aria-label={`Tono: ${formatTone(practice.settings.transpose)}. Volver al original`}
                    title="Volver al tono original"
                    onClick={resetShift}
                  >
                    {formatTone(practice.settings.transpose)}
                  </button>
                  <button
                    type="button"
                    aria-label="Subir medio tono"
                    title="Subir ½ tono (1 semitono)"
                    onClick={() => shiftBy(1)}
                  >
                    +½
                  </button>
                  <button
                    type="button"
                    aria-label="Subir un tono"
                    title="Subir 1 tono (2 semitonos)"
                    onClick={() => shiftBy(2)}
                  >
                    +1
                  </button>
                  {(shiftBusy ||
                    practice.settings.transpose !== audioShift) && (
                    <span className="transpose-busy" role="status">
                      <LoaderCircle size={14} className="spin" /> Transponiendo…
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="voice-toggle"
                  aria-pressed={practice.settings.prefer_flats}
                  aria-label={
                    practice.settings.prefer_flats
                      ? "Usar sostenidos"
                      : "Usar bemoles"
                  }
                  title="Cambiar entre sostenidos (G♯) y bemoles (A♭)"
                  onClick={toggleFlats}
                >
                  {practice.settings.prefer_flats
                    ? "♭ Bemoles"
                    : "♯ Sostenidos"}
                </button>
                {practice.settings.transpose !== 0 && !locked && (
                  <button
                    type="button"
                    className="voice-toggle"
                    title="Este tono pasa a ser el tono original de la pista (acordes y audio)"
                    disabled={busy || dirty || practice.pending}
                    onClick={() => void rebaseKey()}
                  >
                    Fijar como tono original
                  </button>
                )}
                {keyShift !== 0 && (
                  <span className="key-base" title="Tono original ya ajustado">
                    Base {keyShift > 0 ? "+" : "−"}
                    {formatTone(Math.abs(keyShift)).replace(/^\+/, "")}
                  </span>
                )}
                <button
                  type="button"
                  className="voice-toggle"
                  aria-pressed={voiceOff}
                  aria-label={voiceOff ? "Activar la voz" : "Silenciar la voz"}
                  title={
                    cacheKey
                      ? "Silenciar o activar la voz"
                      : "Silenciar la voz (la primera vez separa las pistas; tarda unos minutos)"
                  }
                  disabled={busy || !audioSource}
                  onClick={() => void toggleVoice()}
                >
                  {voiceOff ? <MicOff size={17} /> : <Mic size={17} />}
                  {voiceOff && !mixer.ready
                    ? "Preparando…"
                    : voiceOff
                      ? "Voz apagada"
                      : "Voz"}
                </button>
              </div>
              {!!practice.settings.markers.length && (
                <select
                  className="section-jump"
                  aria-label="Ir a sección"
                  value=""
                  onChange={(e) => {
                    const marker = practice.settings.markers.find(
                      (m) => m.id === e.target.value,
                    );
                    if (marker) seekSection(marker.start_ms);
                  }}
                >
                  <option value="">Secciones…</option>
                  {practice.settings.markers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title} · {clock(m.start_ms)}
                    </option>
                  ))}
                </select>
              )}
              {practice.settings.metronome_enabled && (
                <span
                  className="metronome-beat"
                  data-testid="metronome-beat"
                  aria-label={`Pulso ${transport.beat}`}
                >
                  {transport.beat || "—"}/{practice.settings.beats_per_bar}
                </span>
              )}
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
              onLoadedMetadata={(e) => {
                const pending = resume.current;
                if (!pending) return;
                resume.current = null;
                e.currentTarget.currentTime = pending.time;
                if (pending.play) void e.currentTarget.play().catch(() => {});
              }}
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime * 1000)}
              onPlay={() => setPlaying(true)}
              onPause={(event) => {
                setPlaying(false);
                if (!event.currentTarget.ended) setAuditionLoop(null);
              }}
              onEnded={() => {
                if (playbackSettings.loop_enabled) return;
                setPlaying(false);
                setTime(song.duration_ms);
              }}
              onError={() => {
                setAudioError(true);
                setPlaying(false);
              }}
            />
          </section>
          {
            <PracticeTools
              settings={practice.settings}
              contentRevision={song.revision}
              onChange={changePractice}
              onSave={async () => {
                await practice.save();
                notify("Práctica guardada.");
              }}
              pending={practice.pending}
              saving={practice.saving}
              busy={busy || saving}
              duration={song.duration_ms}
              getTime={() =>
                audio.current ? audio.current.currentTime * 1000 : time
              }
              onSeek={seekSection}
              onEstimateTempo={() => api.estimateTempo(song.id)}
              onOpenTracks={() => setTracksRequested(true)}
              onPrepareStems={async () => {
                if (dirty)
                  throw new Error(
                    "Guarda las correcciones antes de preparar las pistas.",
                  );
                setTracksError("");
                await onPrepareStems();
              }}
              stems={{
                available: tracks.length === 4,
                loading: tracksLoading || mixer.loading || busy,
                error: tracksError || undefined,
              }}
              mixerEnabled={mixerEnabled}
              onMixerEnabled={(enabled) => {
                setTracksError("");
                setMixerEnabled(enabled);
              }}
              stemGains={stemGains}
              onStemGain={(name, gain) =>
                setStemGains((current) => ({ ...current, [name]: gain }))
              }
              chords={chords}
              onReview={correctChord}
              onAudition={audition}
            />
          }
          {auditionLoop && (
            <div className="review-loop-status">
              <span>Revisión en bucle</span>
              <button
                className="button small"
                onClick={() => setAuditionLoop(null)}
              >
                Salir del bucle de revisión
              </button>
            </div>
          )}
          {transport.error && <p className="field-error">{transport.error}</p>}
          {view === "edit" &&
            (practice.settings.transpose !== 0 ||
              practice.settings.capo !== 0) && (
              <p className="notice">
                Las correcciones se guardan en el tono original.
              </p>
            )}
          {
            <SongChordDiagrams
              chords={diagramChords}
              activeLabel={diagramActive}
              onOpen={onOpenChords}
            />
          }
          <div className="results-toolbar">
            <div className="results-tabs">
              <button
                className={view === "prompter" ? "selected" : ""}
                aria-label="Teleprompter"
                onClick={() => setView("prompter")}
              >
                Teleprompter
              </button>
              <button
                className={view === "edit" ? "selected" : ""}
                aria-label="Editar letra y acordes"
                disabled={busy}
                onClick={() => setView("edit")}
              >
                <MousePointer2 size={17} /> Editar letra y acordes
                {dirty ? " *" : ""}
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
              {view === "edit" && (
                <>
                  <button
                    className="button"
                    aria-label="Editar letra"
                    disabled={busy || saving || locked}
                    onClick={() => setLyricDialog(true)}
                  >
                    <Pencil size={17} /> Editar letra
                  </button>
                  <button
                    className="button"
                    aria-label="Añadir parte instrumental"
                    disabled={busy || saving || locked}
                    onClick={() => setSectionDialog(true)}
                  >
                    <ListPlus size={17} /> Añadir parte
                  </button>
                  <button
                    className="button"
                    aria-label="Deshacer último cambio"
                    disabled={locked || !chordHistory.current.length}
                    onClick={undoChords}
                  >
                    <Undo2 size={17} /> Deshacer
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
          {view === "prompter" ? (
            <div className="results-grid">
              <section
                className="lyrics-card prompter-card"
                aria-label="Teleprompter"
              >
                <Teleprompter
                  lyrics={alignedLyrics}
                  chords={viewChords}
                  practice={practice.settings}
                  duration={song.duration_ms}
                  audio={audio}
                  time={time}
                  playing={playing}
                  canPlay={!!audioSource}
                  textSize={textSize}
                  onTextSize={setTextSize}
                  onSeek={seek}
                  onTogglePlay={() => void togglePlay()}
                  onOpenChord={onOpenChords}
                  notes={practice.settings.notes ?? []}
                  onNotes={(notes) => {
                    changePractice({ ...practice.settings, notes });
                    void practice.save().catch((e) => notify(String(e), true));
                  }}
                />
              </section>
            </div>
          ) : (
            <div
              className={`results-grid ${showSequence ? "with-sequence" : ""}`}
            >
              <section
                className="lyrics-card chord-edit-card"
                aria-label="Editar letra y acordes"
                onKeyDown={(e) => {
                  if (
                    (e.ctrlKey || e.metaKey) &&
                    e.key.toLowerCase() === "z" &&
                    !(e.target instanceof HTMLInputElement)
                  ) {
                    e.preventDefault();
                    undoChords();
                  }
                }}
              >
                {locked && (
                  <p className="edit-hint locked-hint" role="status">
                    <Lock size={14} /> Pista bloqueada: solo lectura. Quita el
                    candado con clic derecho sobre el título.
                  </p>
                )}
                <p className="edit-hint">
                  <strong>Arrastra</strong> un acorde justo sobre la sílaba
                  donde cambia (su segundo no se mueve) ·{" "}
                  <strong>doble clic</strong> en un acorde para cambiarlo, o en
                  la letra para añadir uno con su segundo · selecciona y pulsa{" "}
                  <kbd>Supr</kbd> para quitarlo · <kbd>Ctrl</kbd>+<kbd>Z</kbd>{" "}
                  deshace.
                  {(practice.settings.transpose !== 0 ||
                    practice.settings.capo !== 0) &&
                    " Se muestran en el tono original."}
                </p>
                {selectedChord && selectedChord.label !== "N" ? (
                  <div
                    className="chord-time-bar"
                    role="group"
                    aria-label="Segundo del acorde"
                  >
                    <strong>{selectedChord.label}</strong>
                    <label>
                      suena en{" "}
                      <input
                        key={selectedChord.start_ms}
                        className="text-input time-input"
                        aria-label="Tiempo del acorde seleccionado"
                        inputMode="decimal"
                        placeholder="0:00.0"
                        defaultValue={formatTime(selectedChord.start_ms)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter") e.currentTarget.blur();
                        }}
                        onBlur={(e) => {
                          const value = parseTime(e.target.value);
                          if (value === null) {
                            notify(
                              "Escribe el tiempo como 1:44 o 1:44.9.",
                              true,
                            );
                            e.target.value = formatTime(selectedChord.start_ms);
                          } else if (value !== selectedChord.start_ms)
                            retimeSelected(value);
                        }}
                      />
                    </label>
                    <button
                      className="button small"
                      onClick={() => retimeSelected(playerMs())}
                    >
                      Usar posición del reproductor
                    </button>
                  </div>
                ) : (
                  <div className="chord-time-bar" role="status">
                    <span>
                      Selecciona un acorde para ver o cambiar el segundo en que
                      suena.
                    </span>
                  </div>
                )}
                {!lyrics.length && (
                  <p className="lyrics-info">
                    Sin letra. Pulsa «Editar letra» para escribirla.
                  </p>
                )}
                <ChordSheet
                  key={song.id}
                  lyrics={alignedLyrics}
                  chords={editBase}
                  time={time}
                  onSeek={seek}
                  textSize={textSize}
                  follow={false}
                  edit={locked ? undefined : sheetEdit}
                  getTime={playerMs}
                  flats={practice.settings.prefer_flats}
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
      {lyricDialog && (
        <LyricTextDialog
          initial={lyricsToText(lyrics)}
          onClose={() => setLyricDialog(false)}
          onApply={(text) => {
            const next = applyLyricText(lyrics, chords, text, song.duration_ms);
            if (!next) {
              notify("No cabe esa letra en la duración de la canción.", true);
              return;
            }
            setLyricDialog(false);
            chordHistory.current = [
              ...chordHistory.current.slice(-49),
              { lyrics, chords },
            ];
            setLyrics(next.lyrics);
            setChords(next.chords);
            setSelectedChord(null);
            markDirty();
          }}
        />
      )}
      {sectionDialog && (
        <SectionDialog
          startMs={playerMs()}
          lyrics={lyrics}
          durationMs={song.duration_ms}
          getPlayerMs={playerMs}
          onClose={() => setSectionDialog(false)}
          onApply={(kind, start, end) => {
            const result = insertSection(
              lyrics,
              chords,
              kind,
              start,
              end,
              song.duration_ms,
            );
            if (typeof result === "string") {
              notify(result, true);
              return;
            }
            setSectionDialog(false);
            chordHistory.current = [
              ...chordHistory.current.slice(-49),
              { lyrics, chords },
            ];
            setLyrics(result.lyrics);
            markDirty();
            notify(
              "Parte añadida. Haz doble clic sobre un ♪ para poner un acorde.",
            );
          }}
        />
      )}
      {deleteOpen && (
        <DeleteSongDialog
          title={song.title}
          dirty={dirty || practice.pending}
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

function SectionDialog({
  startMs,
  lyrics,
  durationMs,
  getPlayerMs,
  onClose,
  onApply,
}: {
  startMs: number;
  lyrics: LyricSegment[];
  durationMs: number;
  getPlayerMs: () => number;
  onClose: () => void;
  onApply: (kind: string, start: number, end: number) => void;
}) {
  const startAt = Math.max(0, Math.round(startMs));
  const nextLyric = lyrics.find((l) => l.start_ms > startAt)?.start_ms;
  const [kind, setKind] = useState<string>(SECTION_KINDS[0].id);
  const [start, setStart] = useState(formatTime(startAt));
  const [end, setEnd] = useState(
    formatTime(Math.min(durationMs, nextLyric ?? durationMs, startAt + 8000)),
  );
  const startValue = parseTime(start);
  const endValue = parseTime(end);
  return (
    <div className="modal-backdrop">
      <section
        className="dialog section-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="section-dialog-title"
      >
        <button
          className="dialog-close icon-button"
          aria-label="Cerrar añadir parte"
          onClick={onClose}
        >
          <X size={20} />
        </button>
        <h2 id="section-dialog-title">Añadir parte instrumental</h2>
        <p>
          Crea un tramo con nombre (intro, solo, cortes…) y una fila de ♪ para
          poner sus acordes con doble clic. Debe caer en un hueco sin letra.
        </p>
        <div className="section-kinds" role="radiogroup" aria-label="Tipo">
          {SECTION_KINDS.map((k) => (
            <button
              key={k.id}
              role="radio"
              aria-checked={kind === k.id}
              className={kind === k.id ? "selected" : ""}
              onClick={() => setKind(k.id)}
            >
              {k.label}
            </button>
          ))}
        </div>
        <div className="section-times">
          <label>
            Empieza en
            <input
              className="text-input"
              aria-label="Empieza en"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            Termina en
            <input
              className="text-input"
              aria-label="Termina en"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
        </div>
        <button
          className="button"
          onClick={() => setStart(formatTime(getPlayerMs()))}
        >
          Usar posición del reproductor como inicio
        </button>
        <div className="dialog-footer">
          <button className="button" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="button primary"
            disabled={
              startValue === null || endValue === null || endValue <= startValue
            }
            onClick={() => onApply(kind, startValue!, endValue!)}
          >
            <Check size={16} /> Añadir
          </button>
        </div>
      </section>
    </div>
  );
}

function LyricTextDialog({
  initial,
  onClose,
  onApply,
}: {
  initial: string;
  onClose: () => void;
  onApply: (text: string) => void;
}) {
  const [text, setText] = useState(initial);
  return (
    <div className="modal-backdrop">
      <section
        className="dialog lyric-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lyric-dialog-title"
      >
        <button
          className="dialog-close icon-button"
          aria-label="Cerrar edición de letra"
          onClick={onClose}
        >
          <X size={20} />
        </button>
        <h2 id="lyric-dialog-title">Editar letra</h2>
        <p>
          Un renglón por frase. Lo que no cambies conserva su tiempo y sus
          acordes; los renglones nuevos se reparten en el hueco que dejan los
          vecinos. Al guardar, esta letra reemplaza a la de la app y la versión
          automática no se puede recuperar.
        </p>
        <textarea
          className="text-input lyric-textarea"
          aria-label="Letra de la canción"
          value={text}
          rows={16}
          spellCheck
          autoFocus
          onChange={(e) => setText(e.target.value)}
        />
        <div className="dialog-footer">
          <button className="button" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="button primary"
            disabled={text === initial}
            onClick={() => onApply(text)}
          >
            <Check size={16} /> Aplicar
          </button>
        </div>
      </section>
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
