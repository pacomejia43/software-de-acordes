import type { ChordSegment, LyricSegment } from "./types";
export function activeAt<T extends { start_ms: number; end_ms: number }>(
  segments: T[],
  time: number,
): T | undefined {
  let low = 0,
    high = segments.length - 1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    const row = segments[middle];
    if (time < row.start_ms) high = middle - 1;
    else if (time >= row.end_ms) low = middle + 1;
    else return row;
  }
  return undefined;
}
export function validateEdits(
  duration: number,
  lyrics: LyricSegment[],
  chords: ChordSegment[],
): string | null {
  if (!Number.isFinite(duration) || duration <= 0)
    return "Analiza la canción antes de editarla.";
  for (const rows of [lyrics, chords]) {
    let previous = 0;
    for (const row of rows) {
      if (
        !Number.isSafeInteger(row.start_ms) ||
        !Number.isSafeInteger(row.end_ms) ||
        row.start_ms < previous ||
        row.start_ms >= row.end_ms ||
        row.end_ms > duration
      )
        return "Los intervalos deben estar ordenados, sin superponerse y dentro de la canción.";
      previous = row.end_ms;
    }
  }
  if (
    chords.some(
      (c) =>
        !c.label.trim() ||
        c.label.length > 64 ||
        !Number.isFinite(c.score) ||
        c.score < 0 ||
        c.score > 1,
    )
  )
    return "Revisa los nombres de los acordes.";
  if (lyrics.some((l) => l.text.length > 16384))
    return "Hay un segmento de letra demasiado largo.";
  return null;
}
export function sections(
  duration: number,
  lyrics: LyricSegment[],
  chords: ChordSegment[],
): {
  start_ms: number;
  end_ms: number;
  text: string | null;
  chords: ChordSegment[];
}[] {
  const rows: {
    start_ms: number;
    end_ms: number;
    text: string | null;
    chords: ChordSegment[];
  }[] = [];
  const add = (start_ms: number, end_ms: number, text: string | null) => {
    if (end_ms > start_ms)
      rows.push({
        start_ms,
        end_ms,
        text,
        chords: chords.filter(
          (c) => c.end_ms > start_ms && c.start_ms < end_ms,
        ),
      });
  };
  let cursor = 0;
  for (const lyric of lyrics) {
    add(cursor, lyric.start_ms, null);
    add(lyric.start_ms, lyric.end_ms, lyric.text);
    cursor = lyric.end_ms;
  }
  add(cursor, duration, null);
  return rows;
}
export function clock(ms: number, decimal = false) {
  if (!Number.isFinite(ms)) return "0:00";
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}${decimal ? "." + String(Math.floor((ms % 1000) / 100)) : ""}`;
}
export const isFinished = (stage: string) =>
  ["completed", "completed_with_warnings", "failed", "cancelled"].includes(
    stage,
  );
