import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Check, Music2, Timer, X } from "lucide-react";
import type { ChordSegment, LyricSegment } from "../lib/types";
import { sheetLines, chordAnchor, chordColumns } from "../lib/chordSheet";
import { activeAt, clock } from "../lib/timeline";
import { formatTime, parseTime } from "../lib/timeText";
import { chordRepresentatives, readableChords } from "../lib/chordDisplay";
import { transposeLabel } from "../lib/transpose";
import { currentChordPosition, scrollForChord } from "../lib/chordFollow";

export interface DropTarget {
  lyric_index: number;
  char_index: number;
  start_ms: number;
}
/**
 * Edición directa: arrastrar cambia la sílaba (el tiempo del acorde no cambia),
 * doble clic renombra o añade, Supr quita. El arrastre usa eventos de puntero
 * porque el arrastre nativo de HTML queda bloqueado en la ventana de Tauri.
 */
export interface ChordSheetEdit {
  selected: ChordSegment | null;
  onSelect: (chord: ChordSegment | null) => void;
  onReplace: (chord: ChordSegment, label: string) => void;
  onDelete: (chord: ChordSegment) => void;
  onMove: (chord: ChordSegment, target: DropTarget) => void;
  onAdd: (target: DropTarget, label: string, start_ms: number) => void;
}

/** Índice (en caracteres) de la letra bajo la posición x y su caja en pantalla. */
function charAtPoint(el: Element | null, x: number) {
  const node = el?.firstChild;
  if (!node || node.nodeType !== Node.TEXT_NODE) return null;
  const units = Array.from(node.textContent ?? "");
  if (!units.length) return null;
  const range = document.createRange();
  let offset = 0;
  for (let i = 0; i < units.length; i++) {
    range.setStart(node, offset);
    range.setEnd(node, offset + units[i].length);
    const rect = range.getBoundingClientRect();
    if (x < rect.right || i === units.length - 1)
      return { index: i, rect, length: units.length };
    offset += units[i].length;
  }
  return null;
}

interface Hit {
  line: number;
  word: number;
  char: number;
  caret: { left: number; top: number; height: number };
}

function AddChordForm({
  defaultMs,
  getPlayerMs,
  anchorWord,
  position,
  onCommit,
  onCancel,
}: {
  defaultMs: number;
  getPlayerMs: () => number;
  anchorWord: string;
  position: { left: number; top: number };
  onCommit: (label: string, ms: number) => void;
  onCancel: () => void;
}) {
  const [label, setLabel] = useState("");
  const [seconds, setSeconds] = useState(formatTime(defaultMs));
  const parsed = parseTime(seconds);
  const ms = parsed ?? 0;
  const ok = !!label.trim() && parsed !== null;
  return (
    <form
      className="chord-add-pop"
      role="dialog"
      aria-label="Añadir acorde"
      style={position}
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onCommit(label.trim(), ms);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onCancel();
      }}
    >
      <strong>Acorde sobre «{anchorWord}»</strong>
      <label>
        Acorde
        <input
          className="chord-input"
          aria-label="Nombre del acorde"
          value={label}
          maxLength={32}
          autoFocus
          onChange={(e) => setLabel(e.target.value)}
        />
      </label>
      <label>
        Minuto en que suena
        <input
          className="chord-input"
          aria-label="Tiempo en que suena"
          inputMode="decimal"
          placeholder="0:00.0"
          value={seconds}
          onChange={(e) => setSeconds(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="text-button"
        onClick={() => setSeconds(formatTime(getPlayerMs()))}
      >
        <Timer size={13} /> Usar posición del reproductor
      </button>
      <div className="chord-add-actions">
        <button type="submit" className="button small primary" disabled={!ok}>
          <Check size={14} /> Añadir
        </button>
        <button type="button" className="button small" onClick={onCancel}>
          <X size={14} /> Cancelar
        </button>
      </div>
    </form>
  );
}

function ChordInput({
  initial,
  onCommit,
  onCancel,
}: {
  initial: string;
  onCommit: (label: string) => void;
  onCancel: () => void;
}) {
  const done = useRef(false);
  const finish = (commit: boolean, value: string) => {
    if (done.current) return;
    done.current = true;
    if (commit && value.trim()) onCommit(value);
    else onCancel();
  };
  return (
    <input
      className="chord-input"
      aria-label="Nombre del acorde"
      defaultValue={initial}
      maxLength={32}
      size={Math.max(3, initial.length + 1)}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(true, e.currentTarget.value);
        if (e.key === "Escape") finish(false, "");
      }}
      onBlur={(e) => finish(true, e.currentTarget.value)}
    />
  );
}

export function ChordSheet({
  lyrics,
  chords,
  time,
  onSeek,
  textSize = 20,
  follow = true,
  onFollowChange,
  edit,
  getTime,
  flats = false,
}: {
  lyrics: LyricSegment[];
  chords: ChordSegment[];
  time: number;
  onSeek: (time: number) => void;
  textSize?: number;
  follow?: boolean;
  onFollowChange?: (enabled: boolean) => void;
  edit?: ChordSheetEdit;
  getTime?: () => number;
  /** Escribe los acordes con bemoles (solo cambia cómo se ven). */
  flats?: boolean;
}) {
  const shown = (label: string) =>
    flats ? transposeLabel(label, 0, true) : label;
  const [inline, setInline] = useState<string | null>(null);
  const [drag, setDrag] = useState<{
    chord: ChordSegment;
    x: number;
    y: number;
    hit: Hit | null;
  } | null>(null);
  const [adding, setAdding] = useState<{
    line: number;
    word: number;
    char: number;
    left: number;
    top: number;
  } | null>(null);
  const suppressClick = useRef(false);
  const sheet = useRef<HTMLDivElement>(null);
  const displayChords = useMemo(() => readableChords(chords), [chords]);
  const representatives = useMemo(
    () => chordRepresentatives(displayChords),
    [displayChords],
  );
  const lines = useMemo(
    () => sheetLines(lyrics, displayChords),
    [lyrics, displayChords],
  );
  const active = activeAt(displayChords, time);
  const activeCue = active && representatives.get(active);
  const instrumental = useMemo(
    () =>
      displayChords.filter(
        (c) =>
          representatives.get(c) === c &&
          c.label !== "N" &&
          !chordAnchor(c, lyrics),
      ),
    [lyrics, displayChords, representatives],
  );
  const position = currentChordPosition(lines, activeCue, time);
  const instrumentalIndex = position
    ? -1
    : instrumental.findIndex((c) => c === activeCue);
  const targetKey = position
    ? `${active?.start_ms}:line:${position.line}:${position.word}:${position.chord}`
    : instrumentalIndex >= 0
      ? `${active?.start_ms}:instrumental:${instrumentalIndex}`
      : null;
  useEffect(() => {
    const root = sheet.current;
    if (!root || !follow || !targetKey) return;
    let frame = 0;
    const reveal = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const target = root.querySelector<HTMLElement>(
          'button[data-current-chord="true"]',
        );
        if (!target) return;
        const bounds = root.getBoundingClientRect();
        const next = scrollForChord(
          {
            left: bounds.left + root.clientLeft,
            top: bounds.top + root.clientTop,
            width: root.clientWidth,
            height: root.clientHeight,
            scrollLeft: root.scrollLeft,
            scrollTop: root.scrollTop,
            scrollWidth: root.scrollWidth,
            scrollHeight: root.scrollHeight,
          },
          target.getBoundingClientRect(),
        );
        if (next)
          root.scrollTo({
            ...next,
            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "auto"
              : "smooth",
          });
      });
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(root);
    reveal();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      if (root.isConnected)
        root.scrollTo({
          left: root.scrollLeft,
          top: root.scrollTop,
          behavior: "auto",
        });
    };
  }, [follow, targetKey, textSize, lines]);
  const pauseFollowing = () => {
    if (!follow) return;
    const root = sheet.current;
    if (root)
      root.scrollTo({
        left: root.scrollLeft,
        top: root.scrollTop,
        behavior: "auto",
      });
    onFollowChange?.(false);
  };
  const hitAt = (x: number, y: number): Hit | null => {
    const root = sheet.current;
    const found = document.elementFromPoint(x, y);
    const wordEl = found?.closest<HTMLElement>(".chord-word[data-pos]");
    if (!root || !wordEl || !root.contains(wordEl)) return null;
    const [li, wi] = wordEl.dataset.pos!.split(":").map(Number);
    const line = lines[li];
    const word = line?.words[wi];
    if (!word || line.kind !== "lyric") return null;
    const hit = charAtPoint(wordEl.querySelector(".sheet-word-text"), x);
    if (!hit) return null;
    return {
      line: li,
      word: wi,
      char: word.start_char + hit.index,
      caret: {
        left: hit.rect.left,
        top: hit.rect.top,
        height: hit.rect.height,
      },
    };
  };
  const startDrag = (event: React.PointerEvent, chord: ChordSegment) => {
    if (!edit || event.button !== 0) return;
    const startX = event.clientX;
    const startY = event.clientY;
    let started = false;
    let last = { x: startX, y: startY };
    let scroller = 0;
    const update = () =>
      setDrag({ chord, x: last.x, y: last.y, hit: hitAt(last.x, last.y) });
    const finish = (commit: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      clearInterval(scroller);
      if (!started) return;
      document.body.style.cursor = "";
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      const hit = commit ? hitAt(last.x, last.y) : null;
      setDrag(null);
      const word = hit && lines[hit.line].words[hit.word];
      if (hit && word)
        edit.onMove(chord, {
          lyric_index: word.lyric_index,
          char_index: hit.char,
          start_ms: chord.start_ms,
        });
    };
    const move = (e: PointerEvent) => {
      last = { x: e.clientX, y: e.clientY };
      if (!started) {
        if (Math.hypot(last.x - startX, last.y - startY) < 5) return;
        started = true;
        edit.onSelect(chord);
        document.body.style.cursor = "grabbing";
        scroller = window.setInterval(() => {
          const root = sheet.current;
          if (!root) return;
          const box = root.getBoundingClientRect();
          const edge = 44;
          const dy =
            last.y < box.top + edge ? -14 : last.y > box.bottom - edge ? 14 : 0;
          const dx =
            last.x < box.left + edge ? -14 : last.x > box.right - edge ? 14 : 0;
          if (dx || dy) {
            root.scrollBy(dx, dy);
            update();
          }
        }, 32);
      }
      update();
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      finish(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  };
  return (
    <div
      ref={sheet}
      className="chord-sheet"
      data-testid="chord-sheet"
      tabIndex={0}
      role="group"
      aria-label="Hoja de letra y acordes"
      style={{ fontSize: textSize }}
      onWheel={pauseFollowing}
      onTouchMove={pauseFollowing}
      onPointerDown={(e) => {
        if (!(e.target as HTMLElement).closest("button")) pauseFollowing();
      }}
      onKeyDown={(e) => {
        if (edit && (e.target as HTMLElement).tagName !== "INPUT") {
          if ((e.key === "Delete" || e.key === "Backspace") && edit.selected) {
            e.preventDefault();
            edit.onDelete(edit.selected);
            return;
          }
          if (e.key === "Escape") edit.onSelect(null);
        }
        if (
          [
            "ArrowUp",
            "ArrowDown",
            "ArrowLeft",
            "ArrowRight",
            "PageUp",
            "PageDown",
            "Home",
            "End",
          ].includes(e.key) ||
          (e.key === " " && e.target === e.currentTarget)
        )
          pauseFollowing();
      }}
    >
      {lines.map((line, i) =>
        line.kind === "blank" ? (
          <div className="sheet-stanza-break" key={i} />
        ) : line.kind === "section" &&
          !line.words.some((w) => w.chords.length) ? (
          <div className="sheet-section-label" key={i}>
            {line.text}
          </div>
        ) : (
          <div
            key={i}
            data-lyric-index={line.lyric_index}
            data-reading-row={line.kind === "lyric" ? i : undefined}
            data-chord-row={
              line.words
                .flatMap((w) => w.chords.map((c) => c.label))
                .join(" ") || undefined
            }
            aria-current={
              line.start_ms <= time && time < line.end_ms ? "true" : undefined
            }
            className={`sheet-line ${line.kind === "lyric" ? "sheet-reading-row" : ""} ${line.start_ms <= time && time < line.end_ms ? "current-lyric" : ""} ${line.kind === "section" ? "sheet-section-label" : ""}`}
          >
            {line.words.map((word, j) => (
              <Fragment key={j}>
                <span
                  className={`chord-word ${drag?.hit?.line === i && drag.hit.word === j ? "drop-over" : ""}`}
                  data-word={word.text}
                  data-pos={line.kind === "lyric" ? `${i}:${j}` : undefined}
                  style={{
                    minWidth: `${Math.max(Array.from(word.text).length, chordColumns(word).width)}ch`,
                  }}
                >
                  <span className="sheet-chords">
                    {word.chords.length
                      ? word.chords.map((c, k) => (
                          <Fragment key={k}>
                            {edit && inline === `${i}:${j}:${k}` ? (
                              <ChordInput
                                initial={shown(c.label)}
                                onCommit={(label) => {
                                  setInline(null);
                                  edit.onReplace(c, label);
                                }}
                                onCancel={() => setInline(null)}
                              />
                            ) : (
                              <button
                                style={{
                                  marginLeft: `${chordColumns(word).gaps[k]}ch`,
                                }}
                                onPointerDown={(e) => startDrag(e, c)}
                                onDragStart={(e) => e.preventDefault()}
                                onDoubleClick={() =>
                                  edit && setInline(`${i}:${j}:${k}`)
                                }
                                aria-pressed={
                                  edit ? edit.selected === c : undefined
                                }
                                className={[
                                  position?.line === i &&
                                  position.word === j &&
                                  position.chord === k
                                    ? "active"
                                    : "",
                                  edit ? "editable" : "",
                                  edit?.selected === c ? "selected" : "",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                                aria-label={`Acorde ${shown(c.label)} sobre ${word.text}`}
                                data-chord={shown(c.label)}
                                data-review-needed={
                                  c.evidence_kind !== "manual" && c.score < 0.62
                                    ? "true"
                                    : undefined
                                }
                                aria-description={
                                  c.evidence_kind !== "manual" && c.score < 0.62
                                    ? "Detección poco segura; disponible en Revisar."
                                    : undefined
                                }
                                aria-current={
                                  position?.line === i &&
                                  position.word === j &&
                                  position.chord === k
                                    ? "true"
                                    : undefined
                                }
                                data-current-chord={
                                  position?.line === i &&
                                  position.word === j &&
                                  position.chord === k
                                    ? "true"
                                    : undefined
                                }
                                onClick={() => {
                                  if (suppressClick.current) return;
                                  edit?.onSelect(c);
                                  onSeek(c.start_ms);
                                }}
                              >
                                {shown(c.label)}
                              </button>
                            )}
                          </Fragment>
                        ))
                      : "\u00a0"}
                  </span>
                  <span
                    className="sheet-word-text"
                    onDoubleClick={(e) => {
                      if (!edit || line.kind !== "lyric") return;
                      const hit = charAtPoint(e.currentTarget, e.clientX);
                      setAdding({
                        line: i,
                        word: j,
                        char: word.start_char + (hit?.index ?? 0),
                        left: Math.min(e.clientX, window.innerWidth - 300),
                        top: Math.min(e.clientY + 18, window.innerHeight - 260),
                      });
                    }}
                  >
                    {word.text}
                  </span>
                </span>{" "}
              </Fragment>
            ))}
          </div>
        ),
      )}
      {!!instrumental.length && (
        <div className="sheet-instrumental">
          <span>
            <Music2 size={13} />{" "}
            {lyrics.length
              ? "Pasajes instrumentales"
              : "Instrumental / sin letra"}
          </span>
          <div>
            {instrumental.map((c, i) =>
              edit && inline === `inst:${i}` ? (
                <ChordInput
                  key={i}
                  initial={shown(c.label)}
                  onCommit={(label) => {
                    setInline(null);
                    edit.onReplace(c, label);
                  }}
                  onCancel={() => setInline(null)}
                />
              ) : (
                <button
                  key={i}
                  className={[
                    i === instrumentalIndex ? "active" : "",
                    edit ? "editable" : "",
                    edit?.selected === c ? "selected" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-label={`Acorde instrumental ${shown(c.label)}, ${clock(c.start_ms)}`}
                  aria-current={i === instrumentalIndex ? "true" : undefined}
                  aria-pressed={edit ? edit.selected === c : undefined}
                  data-current-chord={
                    i === instrumentalIndex ? "true" : undefined
                  }
                  data-chord={shown(c.label)}
                  onDoubleClick={() => edit && setInline(`inst:${i}`)}
                  onPointerDown={(e) => startDrag(e, c)}
                  onDragStart={(e) => e.preventDefault()}
                  onClick={() => {
                    if (suppressClick.current) return;
                    edit?.onSelect(c);
                    onSeek(c.start_ms);
                  }}
                >
                  <strong>{shown(c.label)}</strong>
                  <small>{clock(c.start_ms)}</small>
                </button>
              ),
            )}
          </div>
        </div>
      )}
      {edit && adding && lines[adding.line]?.words[adding.word] && (
        <AddChordForm
          anchorWord={lines[adding.line].words[adding.word].text}
          defaultMs={lines[adding.line].words[adding.word].start_ms}
          getPlayerMs={() => getTime?.() ?? time}
          position={{ left: adding.left, top: adding.top }}
          onCancel={() => setAdding(null)}
          onCommit={(label, ms) => {
            const word = lines[adding.line].words[adding.word];
            setAdding(null);
            edit.onAdd(
              {
                lyric_index: word.lyric_index,
                char_index: adding.char,
                start_ms: ms,
              },
              label,
              ms,
            );
          }}
        />
      )}
      {drag && (
        <>
          <div
            className="chord-ghost"
            style={{ left: drag.x + 10, top: drag.y + 10 }}
          >
            {shown(drag.chord.label)}
          </div>
          {drag.hit && (
            <div
              className="drop-caret"
              style={{
                left: drag.hit.caret.left,
                top: drag.hit.caret.top,
                height: drag.hit.caret.height,
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
