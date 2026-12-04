import type { ChordSegment, LyricSegment } from "./types";

/** La letra tal como se edita: un renglón por segmento. */
export function lyricsToText(lyrics: LyricSegment[]): string {
  return lyrics.map((l) => l.text).join("\n");
}

const chars = (text: string) => Array.from(text);

/** Convierte un renglón de letra viejo en el nuevo conservando la posición de las sílabas. */
function remapChar(
  oldText: string,
  newText: string,
  index: number,
): number | null {
  const a = chars(oldText);
  const b = chars(newText);
  if (!b.length) return null;
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix])
    prefix++;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  )
    suffix++;
  let next: number;
  if (index <= prefix) next = index;
  else if (index >= a.length - suffix) next = index + (b.length - a.length);
  else {
    const spanA = a.length - prefix - suffix;
    const spanB = b.length - prefix - suffix;
    next = prefix + Math.floor(((index - prefix) / spanA) * spanB);
  }
  return Math.max(0, Math.min(b.length - 1, next));
}

/** Empareja renglones iguales (LCS) y, entre ellos, los modificados por posición. */
function pairLines(oldLines: string[], newLines: string[]) {
  const n = oldLines.length;
  const m = newLines.length;
  const table = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  );
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[i][j] =
        oldLines[i] === newLines[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
  const pairs = new Map<number, number>(); // nuevo -> viejo
  const flush = (i0: number, i1: number, j0: number, j1: number) => {
    const count = Math.min(i1 - i0, j1 - j0);
    for (let k = 0; k < count; k++) pairs.set(j0 + k, i0 + k);
  };
  let i = 0;
  let j = 0;
  let pi = 0;
  let pj = 0;
  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      flush(pi, i, pj, j);
      pairs.set(j, i);
      i++;
      j++;
      pi = i;
      pj = j;
    } else if (table[i + 1][j] >= table[i][j + 1]) i++;
    else j++;
  }
  flush(pi, n, pj, m);
  return pairs;
}

/**
 * Aplica el texto editado a la letra. Los renglones que no cambian conservan sus
 * tiempos; los modificados conservan su intervalo y las posiciones de los acordes
 * se trasladan a la sílaba equivalente; los nuevos reciben tiempo del hueco entre
 * sus vecinos. Devuelve null si no cabe.
 */
export function applyLyricText(
  oldLyrics: LyricSegment[],
  chords: ChordSegment[],
  text: string,
  duration: number,
): { lyrics: LyricSegment[]; chords: ChordSegment[] } | null {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trimEnd());
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  while (lines.length && !lines[0].trim()) lines.shift();
  const pairs = pairLines(
    oldLyrics.map((l) => l.text),
    lines,
  );
  const times: ({ start: number; end: number } | null)[] = lines.map((_, j) => {
    const old = pairs.get(j);
    return old === undefined
      ? null
      : { start: oldLyrics[old].start_ms, end: oldLyrics[old].end_ms };
  });
  // Reparte el hueco de cada tanda de renglones nuevos entre sus vecinos.
  let j = 0;
  while (j < lines.length) {
    if (times[j]) {
      j++;
      continue;
    }
    let k = j;
    while (k < lines.length && !times[k]) k++;
    const count = k - j;
    const prev = j > 0 ? times[j - 1]! : null;
    const next = k < lines.length ? times[k]! : null;
    let from = prev ? prev.end : 0;
    let to = next ? next.start : duration;
    const wanted = count * 200;
    if (to - from < wanted) {
      const take = wanted - (to - from);
      const prevRoom = prev ? Math.floor((prev.end - prev.start) / 2) : 0;
      const nextRoom = next ? Math.floor((next.end - next.start) / 2) : 0;
      const fromPrev = Math.min(prevRoom, Math.ceil(take / (next ? 2 : 1)));
      const fromNext = Math.min(nextRoom, take - fromPrev);
      if (prev) prev.end -= fromPrev;
      if (next) next.start += fromNext;
      from = prev ? prev.end : 0;
      to = next ? next.start : duration;
    }
    if (to - from < count) return null;
    const weights = lines.slice(j, k).map((l) => Math.max(1, chars(l).length));
    const total = weights.reduce((a, b) => a + b, 0);
    let cursor = from;
    let used = 0;
    for (let q = 0; q < count; q++) {
      used += weights[q];
      const end =
        q === count - 1
          ? to
          : Math.max(
              cursor + 1,
              Math.round(from + ((to - from) * used) / total),
            );
      times[j + q] = {
        start: cursor,
        end: Math.min(end, to - (count - 1 - q)),
      };
      cursor = times[j + q]!.end;
    }
    j = k;
  }
  const newByOld = new Map<number, number>();
  pairs.forEach((old, next) => newByOld.set(old, next));
  const lyrics: LyricSegment[] = lines.map((line, index) => {
    const old = pairs.get(index);
    const same = old !== undefined && oldLyrics[old].text === line;
    return {
      ...(old !== undefined ? oldLyrics[old] : {}),
      text: line,
      start_ms: times[index]!.start,
      end_ms: times[index]!.end,
      words: same ? (oldLyrics[old].words ?? []) : [],
    };
  });
  const nextChords = chords.map((chord) => {
    const anchor = chord.lyric_anchor;
    if (!anchor) return chord;
    const target = newByOld.get(anchor.lyric_index);
    if (target === undefined) return { ...chord, lyric_anchor: null };
    const char = remapChar(
      oldLyrics[anchor.lyric_index].text,
      lines[target],
      anchor.char_index,
    );
    return {
      ...chord,
      lyric_anchor:
        char === null ? null : { lyric_index: target, char_index: char },
    };
  });
  return { lyrics, chords: nextChords };
}
