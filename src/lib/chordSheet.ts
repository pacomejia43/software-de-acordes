import type { ChordSegment, LyricAnchor, LyricSegment } from "./types";
import { chordRepresentatives, readableChords } from "./chordDisplay";
export function isSectionHeading(text: string) {
  return /^(CORO|ESTROFA|VERSO|INTRO|PUENTE|OUTRO|PRE[- ]?CORO|INSTRUMENTAL|SOLO|CORTES?|RIFF|INTERLUDIO)(\s+\d+)?[:.]?$/.test(
    text.trim(),
  );
}
export function chordAnchor(
  chord: ChordSegment,
  lyrics: LyricSegment[],
): LyricAnchor | null {
  if (chord.label === "N") return null;
  const manual = chord.lyric_anchor;
  if (
    manual &&
    lyrics[manual.lyric_index] &&
    manual.char_index >= 0 &&
    manual.char_index < Array.from(lyrics[manual.lyric_index].text).length
  )
    return manual;
  const index = lyrics.findIndex(
    (l) => l.end_ms > chord.start_ms && l.start_ms < chord.end_ms,
  );
  if (index < 0) return null;
  const lyric = lyrics[index];
  const spans = wordSpans(lyric.text).filter((w) => {
    const chars = Array.from(lyric.text);
    const before = chars.slice(0, w.start_char).join("");
    const lineStart = before.lastIndexOf("\n") + 1;
    const line = lyric.text.slice(lineStart).split("\n")[0];
    return !isSectionHeading(line);
  });
  if (!spans.length) return null;
  const words = lyric.words ?? [];
  const timed =
    words.find(
      (w) => w.start_ms <= chord.start_ms && w.end_ms > chord.start_ms,
    ) ??
    [...words].filter((w) => w.start_ms <= chord.start_ms).at(-1) ??
    words[0];
  const fallback = Math.floor(
    Math.max(
      0,
      Math.min(
        0.99999,
        (chord.start_ms - lyric.start_ms) / (lyric.end_ms - lyric.start_ms),
      ),
    ) * spans.length,
  );
  return {
    lyric_index: index,
    char_index: timed?.start_char ?? spans[fallback].start_char,
  };
}
/** Palabra de la letra sobre la que cae un acorde (manual o calculada). */
export function chordWordText(
  chord: ChordSegment,
  lyrics: LyricSegment[],
): string | null {
  const anchor = chordAnchor(chord, lyrics);
  if (!anchor) return null;
  const text = lyrics[anchor.lyric_index]?.text ?? "";
  const spans = wordSpans(text);
  const word =
    spans.find(
      (w) =>
        anchor.char_index >= w.start_char && anchor.char_index < w.end_char,
    ) ?? spans.find((w) => w.start_char >= anchor.char_index);
  return word
    ? word.text.replace(/^[¿¡("'«]+|[.,;:!?)"'»]+$/gu, "") || word.text
    : null;
}
export function wordSpans(
  text: string,
): { text: string; start_char: number; end_char: number }[] {
  const result = [];
  for (const m of text.matchAll(/\S+/gu)) {
    const start_char = Array.from(text.slice(0, m.index)).length;
    result.push({
      text: m[0],
      start_char,
      end_char: start_char + Array.from(m[0]).length,
    });
  }
  return result;
}
interface SheetWord {
  text: string;
  lyric_index: number;
  start_char: number;
  end_char: number;
  start_ms: number;
  end_ms: number;
  chords: ChordSegment[];
  /** Caracteres desde el inicio de la palabra hasta la sílaba donde cae cada acorde. */
  offsets: number[];
}
/**
 * Columnas (en caracteres) para escribir los acordes de una palabra sobre la
 * sílaba exacta: `gaps[k]` es el hueco antes del acorde k y `width` lo que ocupa.
 */
export function chordColumns(word: {
  chords: ChordSegment[];
  offsets: number[];
}): { gaps: number[]; width: number } {
  let col = 0;
  // `gaps` incluye el espacio físico entre acordes contiguos (nunca se pegan).
  const gaps = word.chords.map((chord, k) => {
    const gap = Math.max(0, (word.offsets[k] ?? 0) - col);
    col += gap + Array.from(chord.label).length + 1;
    return gap + (k > 0 ? 1 : 0);
  });
  return { gaps, width: Math.max(0, col - 1) };
}
export interface SheetLine {
  lyric_index: number;
  start_ms: number;
  end_ms: number;
  kind: "lyric" | "section" | "blank";
  text: string;
  words: SheetWord[];
}
export function sheetLines(
  lyrics: LyricSegment[],
  chords: ChordSegment[],
): SheetLine[] {
  chords = readableChords(chords);
  const representatives = chordRepresentatives(chords);
  const anchors = chords
    .filter((c) => representatives.get(c) === c)
    .map((chord) => ({
      chord,
      anchor: chordAnchor(chord, lyrics),
    }));
  const phrases: SheetLine[] = [];
  let lastWasFragment = false;
  lyrics.forEach((lyric, lyric_index) => {
    let offset = 0;
    const parts = lyric.text.split("\n");
    const count = parts
      .filter((p) => !isSectionHeading(p))
      .flatMap(wordSpans).length;
    let rank = 0;
    for (const [partIndex, text] of parts.entries()) {
      const kind = !text.trim()
        ? "blank"
        : isSectionHeading(text)
          ? "section"
          : "lyric";
      const words = wordSpans(text).map((w): SheetWord => {
        const start_char = w.start_char + offset;
        const end_char = w.end_char + offset;
        const timed = (lyric.words ?? []).filter(
          (t) => t.start_char < end_char && t.end_char > start_char,
        );
        const duration = lyric.end_ms - lyric.start_ms;
        const start_ms = timed.length
          ? Math.min(...timed.map((t) => t.start_ms))
          : lyric.start_ms + Math.floor((duration * rank) / Math.max(count, 1));
        const end_ms = timed.length
          ? Math.max(...timed.map((t) => t.end_ms))
          : lyric.start_ms +
            Math.floor((duration * (rank + 1)) / Math.max(count, 1));
        if (kind === "lyric") rank++;
        return {
          ...w,
          lyric_index,
          start_char,
          end_char,
          start_ms,
          end_ms,
          chords: [] as ChordSegment[],
          offsets: [] as number[],
        };
      });
      for (const { chord, anchor } of anchors) {
        if (anchor?.lyric_index !== lyric_index) continue;
        const target = words.find(
          (w) =>
            anchor.char_index >= w.start_char && anchor.char_index < w.end_char,
        );
        if (target) {
          target.chords.push(chord);
          target.offsets.push(anchor.char_index - target.start_char);
        }
      }
      // Dentro de una palabra los acordes se leen de izquierda a derecha.
      for (const w of words) {
        if (w.chords.length < 2) continue;
        const order = w.chords
          .map((_, k) => k)
          .sort((a, b) => w.offsets[a] - w.offsets[b] || a - b);
        const sorted = order.map((k) => w.chords[k]);
        const offsets = order.map((k) => w.offsets[k]);
        w.chords = sorted;
        w.offsets = offsets;
      }
      const phrase: SheetLine = {
        lyric_index,
        start_ms: words[0]?.start_ms ?? lyric.start_ms,
        end_ms: words.at(-1)?.end_ms ?? lyric.end_ms,
        kind,
        text,
        words,
      };
      const fragment = kind === "lyric" && words.length <= 2;
      const previous = phrases.at(-1);
      if (
        fragment &&
        lastWasFragment &&
        partIndex === 0 &&
        previous?.kind === "lyric" &&
        phrase.start_ms >= previous.end_ms &&
        phrase.start_ms - previous.end_ms <= 500 &&
        phrase.end_ms - previous.start_ms <= 12000 &&
        Array.from(`${previous.text} ${text}`).length <= 80
      ) {
        previous.words.push(...words);
        previous.text += ` ${text}`;
        previous.end_ms = phrase.end_ms;
      } else {
        phrases.push(phrase);
      }
      lastWasFragment = fragment && !/[.!?…]["'»”)]*$/u.test(text.trim());
      offset += Array.from(text).length + 1;
    }
  });
  // A phrase boundary does not introduce another chord change.
  return phrases;
}

/**
 * La letra sigue a los acordes colocados a mano: cada acorde fija en el tiempo la
 * sílaba sobre la que está escrito. Entre dos acordes fijados el tiempo se reparte
 * linealmente; antes y después se conserva la velocidad original de la frase.
 * Solo es una vista derivada: no modifica lo guardado.
 */
export function alignLyrics(
  lyrics: LyricSegment[],
  chords: ChordSegment[],
): LyricSegment[] {
  const pins = new Map<number, { c: number; t: number }[]>();
  for (const chord of chords) {
    const a = chord.lyric_anchor;
    if (!a || chord.label === "N" || !lyrics[a.lyric_index]) continue;
    const list = pins.get(a.lyric_index) ?? [];
    list.push({ c: a.char_index, t: chord.start_ms });
    pins.set(a.lyric_index, list);
  }
  if (!pins.size) return lyrics;
  return lyrics.map((lyric, index) => {
    const raw = pins.get(index);
    if (!raw) return lyric;
    const length = Array.from(lyric.text).length;
    const mpc = Math.max(
      40,
      (lyric.end_ms - lyric.start_ms) / Math.max(length, 1),
    );
    const points: { c: number; t: number }[] = [];
    for (const p of [...raw].sort((x, y) => x.c - y.c || x.t - y.t)) {
      const last = points.at(-1);
      if (last && (p.c <= last.c || p.t < last.t)) continue;
      points.push(p);
    }
    const first = points[0];
    const last = points[points.length - 1];
    const curve = [
      ...(first.c > 0
        ? [{ c: 0, t: Math.max(0, first.t - first.c * mpc) }]
        : []),
      ...points,
      ...(last.c < length
        ? [{ c: length, t: last.t + (length - last.c) * mpc }]
        : []),
    ];
    const at = (c: number) => {
      if (c <= curve[0].c) return curve[0].t;
      for (let i = 1; i < curve.length; i++) {
        const a = curve[i - 1];
        const b = curve[i];
        if (c <= b.c)
          return b.c === a.c
            ? b.t
            : a.t + ((b.t - a.t) * (c - a.c)) / (b.c - a.c);
      }
      return curve[curve.length - 1].t;
    };
    const words = wordSpans(lyric.text).map((w) => ({
      text: w.text,
      start_char: w.start_char,
      end_char: w.end_char,
      start_ms: Math.round(at(w.start_char)),
      end_ms: Math.max(
        Math.round(at(w.start_char)) + 1,
        Math.round(at(w.end_char)),
      ),
    }));
    return {
      ...lyric,
      start_ms: Math.round(curve[0].t),
      end_ms: Math.max(
        Math.round(curve[0].t) + 1,
        Math.round(curve[curve.length - 1].t),
      ),
      words,
    };
  });
}
