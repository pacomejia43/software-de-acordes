import { Fragment, useMemo } from "react";
import { Music2 } from "lucide-react";
import type { ChordSegment, LyricSegment } from "../lib/types";
import { sheetLines, chordAnchor } from "../lib/chordSheet";
import { activeAt, clock } from "../lib/timeline";
import { readableChords } from "../lib/chordDisplay";

export function ChordSheet({
  lyrics,
  chords,
  time,
  onSeek,
  textSize = 20,
}: {
  lyrics: LyricSegment[];
  chords: ChordSegment[];
  time: number;
  onSeek: (time: number) => void;
  textSize?: number;
}) {
  const displayChords = useMemo(() => readableChords(chords), [chords]);
  const lines = useMemo(
    () => sheetLines(lyrics, displayChords),
    [lyrics, displayChords],
  );
  const active = activeAt(displayChords, time);
  const instrumental = useMemo(
    () =>
      displayChords.filter((c) => c.label !== "N" && !chordAnchor(c, lyrics)),
    [lyrics, displayChords],
  );
  return (
    <div
      className="chord-sheet"
      data-testid="chord-sheet"
      style={{ fontSize: textSize }}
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
                  className="chord-word"
                  data-word={word.text}
                  style={{
                    minWidth: `${Math.max(Array.from(word.text).length, word.chords.map((c) => Array.from(c.label).length).reduce((a, b) => a + b + 1, 0) - 1)}ch`,
                  }}
                >
                  <span className="sheet-chords">
                    {word.chords.length
                      ? word.chords.map((c, k) => (
                          <Fragment key={k}>
                            <button
                              className={c === active ? "active" : ""}
                              aria-label={`Acorde ${c.label} sobre ${word.text}`}
                              data-chord={c.label}
                              onClick={() =>
                                onSeek(Math.max(c.start_ms, line.start_ms))
                              }
                            >
                              {c.label}
                            </button>
                            {k < word.chords.length - 1 ? " " : null}
                          </Fragment>
                        ))
                      : "\u00a0"}
                  </span>
                  <span className="sheet-word-text">{word.text}</span>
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
            {instrumental.map((c, i) => (
              <button
                key={i}
                className={c === active ? "active" : ""}
                onClick={() => onSeek(c.start_ms)}
              >
                <strong>{c.label}</strong>
                <small>{clock(c.start_ms)}</small>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
