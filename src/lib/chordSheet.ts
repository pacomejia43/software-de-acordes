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
export interface SheetLine {
  lyric_index: number;
  start_ms: number;
  end_ms: number;
  kind: "lyric" | "section" | "blank";
  text: string;
  words: {
    text: string;
    start_char: number;
    end_char: number;
    chords: ChordSegment[];
  }[];
}
export function sheetLines(
  lyrics: LyricSegment[],
  chords: ChordSegment[],
): SheetLine[] {
  const anchors = chords.map((chord) => ({
    chord,
    anchor: chordAnchor(chord, lyrics),
  }));
  const lines: SheetLine[] = [];
  lyrics.forEach((lyric, lyric_index) => {
    let offset = 0;
    for (const text of lyric.text.split("\n")) {
      const words = wordSpans(text).map((w) => ({
        ...w,
        start_char: w.start_char + offset,
        end_char: w.end_char + offset,
        chords: [] as ChordSegment[],
      }));
      for (const { chord, anchor } of anchors) {
        if (anchor?.lyric_index !== lyric_index) continue;
        const target = words.find(
          (w) =>
            anchor.char_index >= w.start_char && anchor.char_index < w.end_char,
        );
        if (target) target.chords.push(chord);
      }
      lines.push({
        lyric_index,
        start_ms: lyric.start_ms,
        end_ms: lyric.end_ms,
        kind: !text.trim()
          ? "blank"
          : isSectionHeading(text)
            ? "section"
            : "lyric",
        text,
        words,
      });
      offset += Array.from(text).length + 1;
    }
  });
  return lines;
}
