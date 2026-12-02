import type { SheetLine } from "./chordSheet";
import type { ChordSegment } from "./types";

export interface ChordPosition {
  line: number;
  word: number;
  chord: number;
}

export function currentChordPosition(
  lines: SheetLine[],
  active: ChordSegment | undefined,
  time: number,
): ChordPosition | null {
  if (!active || active.label === "N") return null;
  const positions: ChordPosition[] = [];
  lines.forEach((line, i) =>
    line.words.forEach((word, j) =>
      word.chords.forEach((chord, k) => {
        if (chord === active) positions.push({ line: i, word: j, chord: k });
      }),
    ),
  );
  const current = positions.filter(
    (p) => lines[p.line].start_ms <= time && time < lines[p.line].end_ms,
  );
  return (
    current.find((p) => lines[p.line].kind === "lyric") ??
    current[0] ??
    positions.filter((p) => lines[p.line].start_ms <= time).at(-1) ??
    positions[0] ??
    null
  );
}

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}
interface ScrollViewport extends Rect {
  scrollLeft: number;
  scrollTop: number;
  scrollWidth: number;
  scrollHeight: number;
}

export function scrollForChord(
  viewport: ScrollViewport,
  target: Rect,
): { left: number; top: number } | null {
  if (viewport.width <= 0 || viewport.height <= 0) return null;
  const marginX = Math.min(20, viewport.width * 0.1);
  const marginY = Math.min(28, viewport.height * 0.1);
  let left = viewport.scrollLeft;
  let top = viewport.scrollTop;
  if (
    target.left < viewport.left + marginX ||
    target.left + target.width > viewport.left + viewport.width - marginX
  ) {
    left +=
      target.left -
      viewport.left -
      Math.min(
        viewport.width * 0.35,
        Math.max(marginX, viewport.width - target.width - marginX),
      );
  }
  if (
    target.top < viewport.top + marginY ||
    target.top + target.height > viewport.top + viewport.height * 0.75
  ) {
    top += target.top - viewport.top - viewport.height * 0.33;
  }
  left = Math.max(
    0,
    Math.min(left, Math.max(0, viewport.scrollWidth - viewport.width)),
  );
  top = Math.max(
    0,
    Math.min(top, Math.max(0, viewport.scrollHeight - viewport.height)),
  );
  return Math.abs(left - viewport.scrollLeft) < 1 &&
    Math.abs(top - viewport.scrollTop) < 1
    ? null
    : { left, top };
}
