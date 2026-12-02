import type { ChordSegment } from "./types";

// One notation cue per chord change. Keep uncertain time in the timeline:
// a later confirmation of the same chord reuses its cue, not its duration.
export function chordRepresentatives(
  chords: ChordSegment[],
): Map<ChordSegment, ChordSegment> {
  const result = new Map<ChordSegment, ChordSegment>();
  let previous: ChordSegment | undefined;
  let edge = 0;
  for (const chord of chords) {
    if (chord.start_ms !== edge) previous = undefined;
    if (chord.label === "N") {
      if (chord.evidence_kind !== "ambiguous") previous = undefined;
      result.set(chord, chord);
    } else {
      const cue = previous?.label === chord.label ? previous : chord;
      result.set(chord, cue);
      previous = cue;
    }
    edge = chord.end_ms;
  }
  return result;
}

// Reading view only: keep the stored analysis and manual edits intact.
export function readableChords(chords: ChordSegment[]): ChordSegment[] {
  const result: ChordSegment[] = [];
  const extend = (left: ChordSegment, right: ChordSegment): ChordSegment => ({
    ...left,
    end_ms: right.end_ms,
    lyric_anchor: left.lyric_anchor ?? right.lyric_anchor,
  });
  for (let i = 0; i < chords.length; i++) {
    const current = chords[i];
    const previous = result.at(-1);
    if (previous && previous.label !== "N" && current.label === "N") {
      let next = i;
      let edge = previous.end_ms;
      while (
        chords[next]?.label === "N" &&
        chords[next].evidence_kind === "ambiguous" &&
        chords[next].start_ms === edge
      ) {
        edge = chords[next].end_ms;
        next++;
      }
      if (
        next > i &&
        edge - previous.end_ms <= 500 &&
        chords[next]?.label === previous.label &&
        chords[next].start_ms === edge
      ) {
        result[result.length - 1] = extend(previous, chords[next]);
        i = next;
        continue;
      }
    }
    if (
      previous?.label === current.label &&
      previous.end_ms === current.start_ms &&
      (current.label !== "N" ||
        previous.evidence_kind === current.evidence_kind)
    ) {
      result[result.length - 1] = extend(previous, current);
    } else {
      result.push(current);
    }
  }
  return result;
}
