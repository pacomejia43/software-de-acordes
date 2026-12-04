import { chordAnchor } from "./chordSheet";
import type { ChordSegment, LyricSegment } from "./types";

/** La letra tal como se edita: un renglón por segmento. */
export function lyricsToText(lyrics: LyricSegment[]): string {
  return lyrics.map((l) => l.text).join("\n");
}

const isSpace = (c: string) => /\s/u.test(c);

interface Stream {
  chars: string[];
  lyric: number[];
  char: number[];
}
/** Solo los caracteres visibles: separar o juntar renglones no los cambia. */
function streamOf(texts: string[]): Stream {
  const stream: Stream = { chars: [], lyric: [], char: [] };
  texts.forEach((text, i) =>
    Array.from(text).forEach((c, k) => {
      if (isSpace(c)) return;
      stream.chars.push(c);
      stream.lyric.push(i);
      stream.char.push(k);
    }),
  );
  return stream;
}

/** Para cada carácter nuevo, el carácter viejo que le corresponde (o -1). */
function matchStreams(a: string[], b: string[]): Int32Array {
  const map = new Int32Array(b.length).fill(-1);
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
    map[prefix] = prefix;
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    map[b.length - 1 - suffix] = a.length - 1 - suffix;
    suffix++;
  }
  const n = a.length - prefix - suffix;
  const m = b.length - prefix - suffix;
  if (n <= 0 || m <= 0) return map;
  if (n * m > 16_000_000) {
    // Tramo enorme: correspondencia proporcional.
    for (let j = 0; j < m; j++)
      map[prefix + j] = prefix + Math.min(n - 1, Math.floor((j * n) / m));
    return map;
  }
  const w = m + 1;
  const table = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[i * w + j] =
        a[prefix + i] === b[prefix + j]
          ? table[(i + 1) * w + j + 1] + 1
          : Math.max(table[(i + 1) * w + j], table[i * w + j + 1]);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[prefix + i] === b[prefix + j]) {
      map[prefix + j] = prefix + i;
      i++;
      j++;
    } else if (table[(i + 1) * w + j] >= table[i * w + j + 1]) i++;
    else j++;
  }
  return map;
}

/**
 * Aplica el texto editado a la letra. Cada acorde queda atado al mismo carácter
 * visible de antes (aunque cambien los saltos de renglón o se corrijan palabras),
 * y los tiempos de los renglones se derivan de la línea de tiempo anterior, de
 * modo que separar la letra en versos no desfasa nada. Devuelve null si no cabe.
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

  const before = streamOf(oldLyrics.map((l) => l.text));
  const after = streamOf(lines);
  const map = matchStreams(before.chars, after.chars);

  // Línea de tiempo vieja por carácter visible: [inicio, fin].
  const spans: [number, number][] = [];
  oldLyrics.forEach((lyric, i) => {
    const count = before.lyric.filter((l) => l === i).length;
    for (let k = 0; k < count; k++)
      spans.push([
        lyric.start_ms + ((lyric.end_ms - lyric.start_ms) * k) / count,
        lyric.start_ms + ((lyric.end_ms - lyric.start_ms) * (k + 1)) / count,
      ]);
  });
  const inverse = new Int32Array(before.chars.length).fill(-1);
  map.forEach((old, j) => {
    if (old >= 0) inverse[old] = j;
  });
  // Posición vieja (decimal) de cada carácter nuevo; los nuevos se interpolan.
  const position: number[] = new Array(after.chars.length).fill(NaN);
  map.forEach((old, j) => {
    if (old >= 0) position[j] = old;
  });
  if (!spans.length) {
    // Sin letra previa: se reparte en toda la canción.
    for (let j = 0; j < position.length; j++) position[j] = j;
  } else {
    let j = 0;
    while (j < position.length) {
      if (!Number.isNaN(position[j])) {
        j++;
        continue;
      }
      let k = j;
      while (k < position.length && Number.isNaN(position[k])) k++;
      const left = j > 0 ? position[j - 1] : -1;
      const right = k < position.length ? position[k] : spans.length;
      for (let q = j; q < k; q++)
        position[q] = left + ((right - left) * (q - j + 1)) / (k - j + 1);
      j = k;
    }
  }
  const total = spans.length || position.length;
  const timeAt = (x: number) => {
    if (!spans.length)
      return (Math.max(0, Math.min(total, x)) * duration) / total;
    const k = Math.max(0, Math.min(spans.length - 1, Math.floor(x)));
    const frac = Math.max(0, Math.min(1, x - k));
    return spans[k][0] + frac * (spans[k][1] - spans[k][0]);
  };

  // Renglones: rango de caracteres visibles de cada uno.
  const ranges = lines.map(() => ({ first: -1, last: -1 }));
  after.lyric.forEach((line, j) => {
    const r = ranges[line];
    if (r.first < 0) r.first = j;
    r.last = j;
  });
  const lyrics: LyricSegment[] = [];
  let cursor = 0;
  for (let i = 0; i < lines.length; i++) {
    const r = ranges[i];
    let start = cursor;
    let end = cursor + 1;
    if (r.first >= 0) {
      start = Math.max(cursor, Math.round(timeAt(position[r.first])));
      end = Math.max(start + 1, Math.round(timeAt(position[r.last] + 1)));
    }
    lyrics.push({ start_ms: start, end_ms: end, text: lines[i], words: [] });
    cursor = end;
  }
  if (cursor > duration) return null;

  // Acordes: los automáticos se fijan primero a su posición actual.
  const nextChords = chords.map((chord) => {
    const anchor =
      chord.lyric_anchor ??
      (chord.label === "N" ? null : chordAnchor(chord, oldLyrics));
    if (!anchor || !oldLyrics[anchor.lyric_index]) return chord;
    let k = before.lyric.findIndex(
      (l, q) => l === anchor.lyric_index && before.char[q] >= anchor.char_index,
    );
    if (k < 0) return { ...chord, lyric_anchor: null };
    let target = inverse[k];
    if (target < 0) {
      // Carácter reemplazado: el siguiente conservado, o el anterior.
      let next = -1;
      for (let q = k + 1; q < before.chars.length && next < 0; q++)
        if (inverse[q] >= 0) next = q;
      let prev = -1;
      for (let q = k - 1; q >= 0 && prev < 0; q--)
        if (inverse[q] >= 0) prev = q;
      k = next >= 0 ? next : prev;
      target = k >= 0 ? inverse[k] : -1;
    }
    if (target < 0) return { ...chord, lyric_anchor: null };
    return {
      ...chord,
      lyric_anchor: {
        lyric_index: after.lyric[target],
        char_index: after.char[target],
      },
    };
  });
  return { lyrics, chords: nextChords };
}
