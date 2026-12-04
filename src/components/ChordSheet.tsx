import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Music2 } from "lucide-react";
import type { ChordSegment, LyricSegment } from "../lib/types";
import { sheetLines, chordAnchor } from "../lib/chordSheet";
import { activeAt, clock } from "../lib/timeline";
import { chordRepresentatives, readableChords } from "../lib/chordDisplay";
import { currentChordPosition, scrollForChord } from "../lib/chordFollow";

export interface DropTarget {
  lyric_index: number;
  char_index: number;
  start_ms: number;
}
/** Direct editing: drag to move, double click to rename or add, Delete to remove. */
export interface ChordSheetEdit {
  selected: ChordSegment | null;
  onSelect: (chord: ChordSegment | null) => void;
  onReplace: (chord: ChordSegment, label: string) => void;
  onDelete: (chord: ChordSegment) => void;
  onMove: (chord: ChordSegment, target: DropTarget) => void;
  onAdd: (target: DropTarget, label: string) => void;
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
}: {
  lyrics: LyricSegment[];
  chords: ChordSegment[];
  time: number;
  onSeek: (time: number) => void;
  textSize?: number;
  follow?: boolean;
  onFollowChange?: (enabled: boolean) => void;
  edit?: ChordSheetEdit;
}) {
  const [inline, setInline] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const dragging = useRef<ChordSegment | null>(null);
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
                  className={`chord-word ${over === `${i}:${j}` ? "drop-over" : ""}`}
                  data-word={word.text}
                  onDragOver={(e) => {
                    if (!edit || !dragging.current) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (over !== `${i}:${j}`) setOver(`${i}:${j}`);
                  }}
                  onDragLeave={() => over === `${i}:${j}` && setOver(null)}
                  onDrop={(e) => {
                    if (!edit || !dragging.current) return;
                    e.preventDefault();
                    const chord = dragging.current;
                    dragging.current = null;
                    setOver(null);
                    edit.onMove(chord, {
                      lyric_index: word.lyric_index,
                      char_index: word.start_char,
                      start_ms: word.start_ms,
                    });
                  }}
                  style={{
                    minWidth: `${Math.max(Array.from(word.text).length, word.chords.map((c) => Array.from(c.label).length).reduce((a, b) => a + b + 1, 0) - 1)}ch`,
                  }}
                >
                  <span className="sheet-chords">
                    {word.chords.length
                      ? word.chords.map((c, k) => (
                          <Fragment key={k}>
                            {edit && inline === `${i}:${j}:${k}` ? (
                              <ChordInput
                                initial={c.label}
                                onCommit={(label) => {
                                  setInline(null);
                                  edit.onReplace(c, label);
                                }}
                                onCancel={() => setInline(null)}
                              />
                            ) : (
                              <button
                                draggable={edit ? true : undefined}
                                onDragStart={(e) => {
                                  if (!edit) return;
                                  dragging.current = c;
                                  e.dataTransfer.effectAllowed = "move";
                                  e.dataTransfer.setData("text/plain", c.label);
                                  edit.onSelect(c);
                                }}
                                onDragEnd={() => {
                                  dragging.current = null;
                                  setOver(null);
                                }}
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
                                aria-label={`Acorde ${c.label} sobre ${word.text}`}
                                data-chord={c.label}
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
                                  edit?.onSelect(c);
                                  onSeek(Math.max(c.start_ms, line.start_ms));
                                }}
                              >
                                {c.label}
                              </button>
                            )}
                            {k < word.chords.length - 1 ? " " : null}
                          </Fragment>
                        ))
                      : edit && inline === `add:${i}:${j}`
                        ? null
                        : "\u00a0"}
                    {edit && inline === `add:${i}:${j}` && (
                      <ChordInput
                        initial=""
                        onCommit={(label) => {
                          setInline(null);
                          edit.onAdd(
                            {
                              lyric_index: word.lyric_index,
                              char_index: word.start_char,
                              start_ms: word.start_ms,
                            },
                            label,
                          );
                        }}
                        onCancel={() => setInline(null)}
                      />
                    )}
                  </span>
                  <span
                    className="sheet-word-text"
                    onDoubleClick={() =>
                      edit &&
                      line.kind === "lyric" &&
                      setInline(`add:${i}:${j}`)
                    }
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
                  initial={c.label}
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
                    edit?.selected === c ? "selected" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-label={`Acorde instrumental ${c.label}, ${clock(c.start_ms)}`}
                  aria-current={i === instrumentalIndex ? "true" : undefined}
                  aria-pressed={edit ? edit.selected === c : undefined}
                  data-current-chord={
                    i === instrumentalIndex ? "true" : undefined
                  }
                  data-chord={c.label}
                  onDoubleClick={() => edit && setInline(`inst:${i}`)}
                  onClick={() => {
                    edit?.onSelect(c);
                    onSeek(c.start_ms);
                  }}
                >
                  <strong>{c.label}</strong>
                  <small>{clock(c.start_ms)}</small>
                </button>
              ),
            )}
          </div>
        </div>
      )}
    </div>
  );
}
