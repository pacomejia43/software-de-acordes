import type { ChordSegment, LyricAnchor, LyricSegment } from "./types";
export function isSectionHeading(text: string) {
  return /^(CORO|ESTROFA|VERSO|INTRO|PUENTE|OUTRO|PRE[- ]?CORO|INSTRUMENTAL)(\s+\d+)?[:.]?$/.test(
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
}
export interface SheetLine {
  lyric_index: number;
  start_ms: number;
  end_ms: number;
  kind: "lyric" | "section" | "blank";
  text: string;
  words: SheetWord[];
  chord: ChordSegment | null;
}
export function sheetLines(
  lyrics: LyricSegment[],
  chords: ChordSegment[],
): SheetLine[] {
  const anchors = chords.map((chord) => ({
    chord,
    anchor: chordAnchor(chord, lyrics),
  }));
  const phrases: SheetLine[] = [];
  lyrics.forEach((lyric, lyric_index) => {
    let offset = 0;
    const parts = lyric.text.split("\n");
    const count = parts
      .filter((p) => !isSectionHeading(p))
      .flatMap(wordSpans).length;
    let rank = 0;
    for (const text of parts) {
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
        };
      });
      for (const { chord, anchor } of anchors) {
        if (anchor?.lyric_index !== lyric_index) continue;
        const target = words.find(
          (w) =>
            anchor.char_index >= w.start_char && anchor.char_index < w.end_char,
        );
        if (target) target.chords.push(chord);
      }
      phrases.push({
        lyric_index,
        start_ms: lyric.start_ms,
        end_ms: lyric.end_ms,
        kind,
        text,
        words,
        chord: null,
      });
      offset += Array.from(text).length + 1;
    }
  });
  // Positions, rather than Whisper's phrase boundaries, define the reading rows.
  // Manual anchors move those boundaries without modifying saved words or times.
  const words = phrases
    .filter((p) => p.kind === "lyric")
    .flatMap((p) => p.words);
  const owners = new Map<SheetWord, ChordSegment>();
  const starts = words.flatMap((word, index) =>
    word.chords.length ? [{ index, chord: word.chords.at(-1)! }] : [],
  );
  starts.forEach(({ index, chord }, i) => {
    const next = starts[i + 1]?.index ?? words.length;
    const adjacent = starts[i + 1]?.chord.start_ms === chord.end_ms;
    let end = index + 1;
    while (end < next && (adjacent || words[end].start_ms < chord.end_ms))
      end++;
    for (let j = index; j < end; j++) owners.set(words[j], chord);
  });
  const lines: SheetLine[] = [];
  let previousPhrase = -1;
  phrases.forEach((phrase, index) => {
    if (phrase.kind !== "lyric") {
      lines.push(phrase);
      previousPhrase = -1;
      return;
    }
    for (const word of phrase.words) {
      const chord = owners.get(word) ?? null;
      const last = lines.at(-1);
      if (
        last?.kind === "lyric" &&
        last.chord === chord &&
        previousPhrase >= 0 &&
        (chord || previousPhrase === index)
      ) {
        last.words.push(word);
        last.text += ` ${word.text}`;
        last.end_ms = Math.max(last.end_ms, word.end_ms);
      } else {
        lines.push({
          lyric_index: word.lyric_index,
          start_ms: word.start_ms,
          end_ms: word.end_ms,
          kind: "lyric",
          text: word.text,
          words: [word],
          chord,
        });
      }
      previousPhrase = index;
    }
  });
  return lines;
}
