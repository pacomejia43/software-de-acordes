import {
  Fragment,
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import {
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  StickyNote,
  RotateCw,
} from "lucide-react";
import type { ChordSegment, LyricSegment } from "../lib/types";
import { sheetLines, type SheetLine } from "../lib/chordSheet";
import { chordRepresentatives, readableChords } from "../lib/chordDisplay";
import { activeAt, clock } from "../lib/timeline";
import { beatAt } from "../lib/practiceTiming";
import { setScreenFullscreen } from "../lib/screen";
import type { PracticeSettings, SongNote } from "../lib/types";

/** Smooth clock for karaoke: follows the audio element on every frame. */
function useFrameTime(
  audio: RefObject<HTMLAudioElement | null>,
  playing: boolean,
  fallback: number,
) {
  const [t, setT] = useState(fallback);
  useEffect(() => {
    if (!playing) {
      setT(audio.current ? audio.current.currentTime * 1000 : fallback);
      return;
    }
    let frame = 0;
    const loop = () => {
      const element = audio.current;
      if (element) setT(element.currentTime * 1000);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing, audio, fallback]);
  return t;
}

const NO_NOTES: SongNote[] = [];
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

interface RowProps {
  line: SheetLine;
  state: "past" | "now" | "future";
  distance: number;
  t: number;
  activeCue: ChordSegment | undefined;
  nextCue: ChordSegment | undefined;
  notes: SongNote[];
  onEditNote: (note: SongNote) => void;
  setRef: (element: HTMLDivElement | null) => void;
  onSeek: (ms: number) => void;
}

const Row = memo(function Row({
  line,
  state,
  distance,
  t,
  activeCue,
  nextCue,
  notes,
  onEditNote,
  setRef,
  onSeek,
}: RowProps) {
  const local = useRef<HTMLDivElement | null>(null);
  // Los acordes de una palabra nunca se encimen: si dos caen muy juntos, el
  // segundo se corre a la derecha del primero (se mide con la letra ya pintada).
  useLayoutEffect(() => {
    const root = local.current;
    if (!root) return;
    const separate = () => {
      root.querySelectorAll<HTMLElement>(".tp-chord-stack").forEach((stack) => {
        const slots = Array.from(stack.children) as HTMLElement[];
        slots.forEach((slot) => (slot.style.marginLeft = "0px"));
        let right = 0;
        for (const slot of slots) {
          const pre = slot.querySelector<HTMLElement>(".tp-pre");
          const chord = slot.querySelector<HTMLElement>(".tp-chord");
          if (!pre || !chord) continue;
          const left = Math.max(pre.offsetWidth, right);
          slot.style.marginLeft = `${left - pre.offsetWidth}px`;
          right = left + chord.offsetWidth + 8;
        }
      });
    };
    separate();
    const observer = new ResizeObserver(separate);
    observer.observe(root);
    void document.fonts?.ready.then(separate);
    return () => observer.disconnect();
  }, [line]);
  if (line.kind === "blank")
    return <div className="tp-gap" ref={setRef} aria-hidden="true" />;
  return (
    <div
      ref={(element) => {
        local.current = element;
        setRef(element);
      }}
      className={`tp-row kind-${line.kind} is-${state}`}
      data-distance={Math.max(-3, Math.min(5, distance))}
      aria-current={state === "now" ? "true" : undefined}
      onClick={() => onSeek(line.start_ms)}
    >
      {line.words.map((word, j) => {
        const progress =
          state === "past"
            ? 1
            : state === "future"
              ? 0
              : clamp01(
                  (t - word.start_ms) /
                    Math.max(1, word.end_ms - word.start_ms),
                );
        const sung = state === "now" && t >= word.end_ms;
        const singing = state === "now" && t >= word.start_ms && !sung;
        return (
          <Fragment key={j}>
            <span className="tp-word">
              <span className="tp-chords">
                {word.chords.length ? (
                  <span className="tp-chord-stack">
                    {word.chords.map((c, k) => {
                      const chordState =
                        c === activeCue
                          ? "now"
                          : c === nextCue
                            ? "next"
                            : c.start_ms < t
                              ? "past"
                              : "future";
                      // El texto oculto antes del acorde mide la sílaba con la
                      // tipografía de la letra, así que cae justo encima de ella.
                      const prefix = Array.from(word.text)
                        .slice(0, word.offsets[k] ?? 0)
                        .join("");
                      return (
                        <span key={k} className="tp-chord-slot">
                          <span className="tp-pre" aria-hidden="true">
                            {prefix}
                          </span>
                          <span
                            className="tp-chord"
                            data-state={chordState}
                            data-chord={c.label}
                          >
                            {c.label}
                          </span>
                        </span>
                      );
                    })}
                  </span>
                ) : (
                  " "
                )}
              </span>
              <span
                className="tp-text"
                data-singing={singing ? "true" : undefined}
                style={
                  { "--p": `${(progress * 100).toFixed(1)}%` } as CSSProperties
                }
              >
                {word.text}
              </span>
            </span>{" "}
          </Fragment>
        );
      })}
      {notes.length > 0 && (
        <div className="tp-notes">
          {notes.map((note) => (
            <button
              key={note.id}
              type="button"
              className="tp-note"
              title="Editar nota"
              onClick={(e) => {
                e.stopPropagation();
                onEditNote(note);
              }}
            >
              {note.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

const QUICK_NOTES = [
  "Atacar",
  "Puntear",
  "Corte",
  "Remate",
  "Silencio",
  "Subir",
  "Bajar",
  "Arpegio",
];
const noteId = () => crypto.getRandomValues(new Uint32Array(4)).join("-");

function NoteEditor({
  initial,
  time,
  onSave,
  onDelete,
  onClose,
}: {
  initial: SongNote | null;
  time: number;
  onSave: (text: string) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(initial?.text ?? "");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const clean = text.trim();
  const valid = clean.length > 0 && Array.from(clean).length <= 120;
  return (
    <form
      className="tp-note-editor"
      aria-label="Nota del músico"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave(clean);
      }}
    >
      <h3>
        {initial ? "Editar nota" : "Nueva nota"}
        <span className="tp-note-time">
          en {clock(initial?.start_ms ?? time)}
        </span>
      </h3>
      <input
        ref={ref}
        type="text"
        value={text}
        maxLength={120}
        placeholder="Ej.: atacar fuerte, puntear, corte…"
        aria-label="Texto de la nota"
        onChange={(e) => setText(e.target.value)}
      />
      <div className="tp-note-quick">
        {QUICK_NOTES.map((q) => (
          <button key={q} type="button" onClick={() => setText(q)}>
            {q}
          </button>
        ))}
      </div>
      <div className="tp-note-actions">
        {initial && (
          <button type="button" className="danger" onClick={onDelete}>
            Quitar
          </button>
        )}
        <button type="button" onClick={onClose}>
          Cancelar
        </button>
        <button type="submit" className="primary" disabled={!valid}>
          Guardar
        </button>
      </div>
    </form>
  );
}

export function Teleprompter({
  lyrics,
  chords,
  practice,
  duration,
  audio,
  time,
  playing,
  canPlay,
  textSize,
  onTextSize,
  onSeek,
  onTogglePlay,
  onOpenChord,
  notes,
  onNotes,
}: {
  lyrics: LyricSegment[];
  chords: ChordSegment[];
  practice: PracticeSettings;
  duration: number;
  audio: RefObject<HTMLAudioElement | null>;
  time: number;
  playing: boolean;
  canPlay: boolean;
  textSize: number;
  onTextSize: (size: number) => void;
  onSeek: (ms: number) => void;
  onTogglePlay: () => void;
  onOpenChord?: (label: string) => void;
  notes: SongNote[];
  onNotes: (notes: SongNote[]) => void;
}) {
  const t = useFrameTime(audio, playing, time);
  const root = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const [offset, setOffset] = useState(0);
  const [ready, setReady] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [noteDraft, setNoteDraft] = useState<{
    note: SongNote | null;
    at: number;
  } | null>(null);

  const display = useMemo(() => readableChords(chords), [chords]);
  const representatives = useMemo(
    () => chordRepresentatives(display),
    [display],
  );
  const cues = useMemo(
    () =>
      display.filter((c) => representatives.get(c) === c && c.label !== "N"),
    [display, representatives],
  );
  const lines = useMemo(() => sheetLines(lyrics, display), [lyrics, display]);

  const active = activeAt(display, t);
  const activeCue = active && representatives.get(active);
  const nextCue = cues.find((c) => c.start_ms > t);
  const nowLabel =
    activeCue && activeCue.label !== "N" ? activeCue.label : null;

  let activeIdx = -1;
  lines.forEach((l, i) => {
    if (l.kind === "lyric" && l.start_ms <= t) activeIdx = i;
  });
  if (activeIdx < 0) activeIdx = lines.findIndex((l) => l.kind === "lyric");
  const notesByLine = useMemo(() => {
    const map = new Map<number, SongNote[]>();
    const first = lines.findIndex((l) => l.kind === "lyric");
    if (first < 0) return map;
    for (const note of notes) {
      let at = first;
      lines.forEach((l, i) => {
        if (l.kind === "lyric" && l.start_ms <= note.start_ms) at = i;
      });
      map.set(at, [...(map.get(at) ?? []), note]);
    }
    return map;
  }, [lines, notes]);
  const rank = useMemo(() => {
    let n = 0;
    return lines.map((l) => (l.kind === "blank" ? n : n++));
  }, [lines]);
  const section = useMemo(() => {
    for (let i = activeIdx; i >= 0; i--)
      if (lines[i]?.kind === "section") return lines[i].text.trim();
    return "";
  }, [lines, activeIdx]);

  // Keep the current line at ~36% of the height so the next lines stay visible.
  useLayoutEffect(() => {
    const view = viewport.current;
    const row = rows.current[activeIdx];
    if (!view || !row) return;
    const place = () => {
      const target = rows.current[activeIdx];
      if (!target || !viewport.current) return;
      setOffset(
        viewport.current.clientHeight * 0.36 -
          (target.offsetTop + target.offsetHeight / 2),
      );
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(view);
    return () => observer.disconnect();
  }, [activeIdx, textSize, lines, expanded]);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const enter = () => {
    setExpanded(true);
    void setScreenFullscreen(true, root.current);
  };
  const leave = () => {
    setExpanded(false);
    void setScreenFullscreen(false);
  };
  const toggleExpanded = () => (expanded ? leave() : enter());
  // Al dar play, el teleprompter ocupa toda la pantalla.
  useEffect(() => {
    if (playing) enter();
  }, [playing]);
  // Si el navegador sale de pantalla completa por su cuenta (Esc), se sale también de la vista ampliada.
  useEffect(() => {
    const sync = () => {
      if (!document.fullscreenElement) setExpanded(false);
    };
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  useEffect(
    () => () => {
      void setScreenFullscreen(false);
    },
    [],
  );
  // Controles ocultos mientras suena; aparecen al mover el ratón o al pausar.
  const [awake, setAwake] = useState(true);
  const sleepTimer = useRef<number | undefined>(undefined);
  const wake = () => {
    setAwake(true);
    window.clearTimeout(sleepTimer.current);
    sleepTimer.current = window.setTimeout(() => setAwake(false), 2500);
  };
  const latest = useRef({ t, canPlay, onTogglePlay, onSeek });
  latest.current = { t, canPlay, onTogglePlay, onSeek };
  useEffect(() => {
    if (!expanded) return;
    wake();
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const now = latest.current;
      wake();
      if (e.key === "Escape") leave();
      else if (e.key === " " && now.canPlay) {
        e.preventDefault();
        now.onTogglePlay();
      } else if (e.key === "ArrowLeft") now.onSeek(now.t - 5000);
      else if (e.key === "ArrowRight") now.onSeek(now.t + 5000);
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      window.clearTimeout(sleepTimer.current);
    };
  }, [expanded]);
  const chromeHidden = expanded && playing && !awake && !noteDraft;

  const untilNext = nextCue ? nextCue.start_ms - t : null;
  const span =
    nextCue && activeCue
      ? Math.max(1, nextCue.start_ms - activeCue.start_ms)
      : nextCue
        ? Math.max(1, nextCue.start_ms)
        : 1;
  const urgency =
    untilNext === null ? 0 : clamp01(untilNext / Math.min(span, 4000));
  const beat = playing && practice.bpm ? beatAt(practice, t) : 0;
  const beats = practice.bpm ? practice.beats_per_bar : 0;

  return (
    <div
      ref={root}
      className={`prompter ${expanded ? "expanded" : ""}`}
      data-chrome={chromeHidden ? "hidden" : "shown"}
      onPointerMove={() => expanded && wake()}
      data-testid="teleprompter"
      tabIndex={0}
      role="region"
      aria-label="Teleprompter de letra y acordes"
      style={
        { "--tp-size": `${Math.round(textSize * 1.9)}px` } as CSSProperties
      }
      onKeyDown={(e) => {
        if (expanded || e.target instanceof HTMLInputElement) return;
        if (e.key === " " && canPlay) {
          e.preventDefault();
          onTogglePlay();
        } else if (e.key === "ArrowLeft") onSeek(t - 5000);
        else if (e.key === "ArrowRight") onSeek(t + 5000);
        else if (e.key === "Escape" && expanded) toggleExpanded();
        else if (e.key.toLowerCase() === "f") toggleExpanded();
        else if (e.key.toLowerCase() === "n")
          setNoteDraft({ note: null, at: Math.round(t) });
      }}
    >
      <header className="tp-hud">
        <div className="tp-section" title="Sección">
          {section || " "}
        </div>
        {beats > 0 && (
          <div className="tp-beats" aria-hidden="true">
            {Array.from({ length: beats }, (_, i) => (
              <i
                key={i}
                className={beat === i + 1 ? "on" : ""}
                data-accent={i === 0}
              />
            ))}
          </div>
        )}
        <div className="tp-chord-hud">
          <div className="tp-now" aria-live="off">
            <span>Ahora</span>
            <strong data-testid="prompter-now">{nowLabel ?? "—"}</strong>
          </div>
          <button
            className="tp-next"
            data-testid="prompter-next"
            disabled={!nextCue}
            style={{ "--u": urgency } as CSSProperties}
            data-urgent={
              untilNext !== null && untilNext < 1200 ? "true" : undefined
            }
            onClick={() => !expanded && nextCue && onOpenChord?.(nextCue.label)}
            aria-label={
              nextCue ? `Siguiente acorde ${nextCue.label}` : "Sin más acordes"
            }
          >
            <span>Siguiente</span>
            <strong>{nextCue?.label ?? "—"}</strong>
            <i className="tp-countdown" aria-hidden="true">
              <b
                style={{
                  transform: `scaleX(${untilNext === null ? 0 : urgency})`,
                }}
              />
            </i>
          </button>
        </div>
      </header>

      <div className="tp-viewport" ref={viewport}>
        <div
          className="tp-track"
          data-ready={ready ? "true" : undefined}
          style={{ transform: `translateY(${offset}px)` }}
        >
          {lines.map((line, i) => (
            <Row
              key={i}
              line={line}
              state={
                i < activeIdx ? "past" : i === activeIdx ? "now" : "future"
              }
              distance={rank[i] - rank[Math.max(activeIdx, 0)]}
              t={i === activeIdx ? t : 0}
              activeCue={activeCue}
              nextCue={nextCue}
              notes={notesByLine.get(i) ?? NO_NOTES}
              onEditNote={(note) => setNoteDraft({ note, at: note.start_ms })}
              setRef={(element) => {
                rows.current[i] = element;
              }}
              onSeek={onSeek}
            />
          ))}
          {!lines.length && (
            <p className="tp-empty">
              {cues.length
                ? "Esta canción no tiene letra: sigue la secuencia de acordes de arriba."
                : "Esta canción no tiene letra ni acordes."}
            </p>
          )}
        </div>
        <div className="tp-fade tp-fade-top" aria-hidden="true" />
        <div className="tp-fade tp-fade-bottom" aria-hidden="true" />
      </div>

      {noteDraft && (
        <NoteEditor
          initial={noteDraft.note}
          time={noteDraft.at}
          onClose={() => setNoteDraft(null)}
          onDelete={() => {
            onNotes(notes.filter((n) => n.id !== noteDraft.note?.id));
            setNoteDraft(null);
          }}
          onSave={(text) => {
            const edited = noteDraft.note
              ? notes.map((n) =>
                  n.id === noteDraft.note?.id ? { ...n, text } : n,
                )
              : [...notes, { id: noteId(), start_ms: noteDraft.at, text }];
            onNotes(
              edited
                .filter((n) => n.start_ms < duration)
                .sort((a, b) => a.start_ms - b.start_ms),
            );
            setNoteDraft(null);
          }}
        />
      )}
      <footer className="tp-controls">
        <button
          className="tp-btn"
          aria-label="Retroceder 10 segundos"
          disabled={!canPlay}
          onClick={() => onSeek(t - 10000)}
        >
          <RotateCcw size={20} />
        </button>
        <button
          className="tp-btn tp-play"
          aria-label={playing ? "Pausar" : "Reproducir"}
          disabled={!canPlay}
          onClick={onTogglePlay}
        >
          {playing ? (
            <Pause size={24} fill="currentColor" />
          ) : (
            <Play size={24} fill="currentColor" />
          )}
        </button>
        <button
          className="tp-btn"
          aria-label="Avanzar 10 segundos"
          disabled={!canPlay}
          onClick={() => onSeek(t + 10000)}
        >
          <RotateCw size={20} />
        </button>
        <input
          className="tp-seek"
          type="range"
          min={0}
          max={Math.max(1, duration)}
          step={100}
          value={Math.round(Math.min(t, duration))}
          aria-label="Posición de la canción"
          disabled={!canPlay}
          onChange={(e) => onSeek(Number(e.target.value))}
        />
        <span className="tp-clock">
          {clock(t)} / {clock(duration)}
        </span>
        <button
          className="tp-btn"
          aria-label="Reducir texto"
          disabled={textSize <= 16}
          onClick={() => onTextSize(Math.max(16, textSize - 2))}
        >
          <Minus size={18} />
        </button>
        <button
          className="tp-btn"
          aria-label="Aumentar texto"
          disabled={textSize >= 32}
          onClick={() => onTextSize(Math.min(32, textSize + 2))}
        >
          <Plus size={18} />
        </button>
        <button
          className="tp-text-btn is-note"
          aria-label="Agregar nota"
          title="Agregar nota en este momento (N)"
          onClick={() => setNoteDraft({ note: null, at: Math.round(t) })}
        >
          <StickyNote size={17} /> Nota
        </button>
        <button
          className="tp-text-btn"
          aria-label={
            expanded ? "Salir de pantalla completa" : "Pantalla completa"
          }
          title="Pantalla completa (F)"
          onClick={toggleExpanded}
        >
          {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          {expanded ? "Salir" : "Pantalla completa"}
        </button>
      </footer>
    </div>
  );
}
