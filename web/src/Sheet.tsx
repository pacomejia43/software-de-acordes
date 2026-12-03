import { Fragment, useEffect, useMemo, useRef } from "react";
import { Plus } from "lucide-react";
import type { Note, Role, SharedSong } from "../shared/model";
import { sheetLines, chordAnchor } from "../../src/lib/chordSheet";
import { chordRepresentatives, readableChords } from "../../src/lib/chordDisplay";
import { currentChordPosition } from "../../src/lib/chordFollow";
import { activeAt, clock } from "../../src/lib/timeline";
import { transposeLabel } from "../../src/lib/transpose";
import { KIND_LABEL, bassLabel, barAt, noteVisible } from "./roles";

export type ChordMode = "full" | "bass" | "none";

interface Props {
  song: SharedSong;
  shift: number;
  mode: ChordMode;
  bars: boolean;
  notes: Note[];
  role: Role;
  time: number;
  follow: boolean;
  textSize: number;
  onFollowChange: (follow: boolean) => void;
  onSeek: (ms: number) => void;
  onAddNote: (atMs: number) => void;
  onEditNote: (note: Note) => void;
}

export function Sheet(props: Props) {
  const { song, shift, mode, bars, role, time, follow } = props;
  const root = useRef<HTMLDivElement>(null);
  const displayChords = useMemo(() => readableChords(song.chords), [song.chords]);
  const representatives = useMemo(
    () => chordRepresentatives(displayChords),
    [displayChords],
  );
  const lines = useMemo(
    () => sheetLines(song.lyrics, displayChords),
    [song.lyrics, displayChords],
  );
  const instrumental = useMemo(
    () =>
      displayChords.filter(
        (c) =>
          representatives.get(c) === c &&
          c.label !== "N" &&
          !chordAnchor(c, song.lyrics),
      ),
    [displayChords, representatives, song.lyrics],
  );
  const label = (raw: string) => {
    const moved = transposeLabel(raw, shift, song.practice.prefer_flats);
    return mode === "bass" ? bassLabel(moved) : moved;
  };

  const active = activeAt(displayChords, time);
  const cue = active && representatives.get(active);
  const position = currentChordPosition(lines, cue, time);
  const instrumentalIndex = position
    ? -1
    : instrumental.findIndex((c) => c === cue);
  const currentLine = lines.findIndex(
    (l) => l.kind === "lyric" && l.start_ms <= time && time < l.end_ms,
  );

  const visible = useMemo(
    () => props.notes.filter((n) => noteVisible(n, role)),
    [props.notes, role],
  );
  const notesByLine = useMemo(() => {
    const anchors = lines
      .map((l, i) => ({ i, start: l.start_ms, ok: l.kind !== "blank" }))
      .filter((l) => l.ok);
    const map = new Map<number, Note[]>();
    for (const note of visible) {
      const target =
        [...anchors].reverse().find((a) => a.start <= note.at_ms) ?? anchors[0];
      if (!target) continue;
      map.set(target.i, [...(map.get(target.i) ?? []), note]);
    }
    return map;
  }, [lines, visible]);

  useEffect(() => {
    if (!follow || currentLine < 0) return;
    const element = root.current?.querySelector<HTMLElement>(
      `[data-line="${currentLine}"]`,
    );
    element?.scrollIntoView({
      block: "center",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }, [follow, currentLine]);

  const pause = () => follow && props.onFollowChange(false);
  const showChords = mode !== "none";

  return (
    <div
      ref={root}
      className="sheet"
      style={{ fontSize: props.textSize }}
      onWheel={pause}
      onTouchMove={pause}
      aria-label="Hoja de letra"
    >
      {lines.map((line, i) => {
        if (line.kind === "blank") return <div className="gap" key={i} />;
        const lineNotes = notesByLine.get(i) ?? [];
        const bar = bars && line.kind === "lyric" ? barAt(line.start_ms, song.practice) : null;
        const isCurrent = i === currentLine;
        return (
          <div
            key={i}
            data-line={i}
            className={`line ${line.kind} ${isCurrent ? "current" : ""}`}
          >
            <div className="row">
              {bars && <span className="bar">{bar ? `c.${bar}` : ""}</span>}
              <div className="words">
                {line.words.map((word, j) => (
                  <Fragment key={j}>
                    <span
                      className="word"
                      style={{
                        minWidth: showChords
                          ? `${Math.max(
                              Array.from(word.text).length,
                              word.chords.reduce(
                                (n, c) => n + Array.from(label(c.label)).length + 1,
                                -1,
                              ),
                            )}ch`
                          : undefined,
                      }}
                    >
                      {showChords && (
                        <span className="chords">
                          {word.chords.length ? (
                            word.chords.map((c, k) => {
                              const now =
                                position?.line === i &&
                                position.word === j &&
                                position.chord === k;
                              return (
                                <Fragment key={k}>
                                  <button
                                    className={now ? "chord now" : "chord"}
                                    aria-current={now ? "true" : undefined}
                                    onClick={() =>
                                      props.onSeek(Math.max(c.start_ms, line.start_ms))
                                    }
                                  >
                                    {label(c.label)}
                                  </button>{" "}
                                </Fragment>
                              );
                            })
                          ) : (
                            " "
                          )}
                        </span>
                      )}
                      <span className="text">{word.text}</span>
                    </span>{" "}
                  </Fragment>
                ))}
              </div>
              <button
                className="add"
                aria-label="Agregar nota en esta línea"
                onClick={() => props.onAddNote(line.start_ms)}
              >
                <Plus size={16} />
              </button>
            </div>
            {lineNotes.map((n) => (
              <button
                key={n.id}
                className={`note kind-${n.kind} ${n.role === role ? "mine" : ""}`}
                onClick={() => props.onEditNote(n)}
              >
                <b>{KIND_LABEL[n.kind]}</b> {n.text}
                {n.role !== role && <small> · {n.role}</small>}
              </button>
            ))}
          </div>
        );
      })}
      {showChords && !!instrumental.length && (
        <div className="instrumental">
          <span>Pasajes instrumentales</span>
          <div>
            {instrumental.map((c, i) => (
              <button
                key={i}
                className={i === instrumentalIndex ? "chord now" : "chord"}
                onClick={() => props.onSeek(c.start_ms)}
              >
                <strong>{label(c.label)}</strong>
                <small>{clock(c.start_ms)}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {!lines.length && !instrumental.length && (
        <p className="empty">Esta canción no tiene letra ni acordes.</p>
      )}
    </div>
  );
}
