import type { PracticeSettings } from "./types";

type Rhythm = Pick<
  PracticeSettings,
  "bpm" | "beat_offset_ms" | "beats_per_bar"
>;
type LoopSettings = Pick<
  PracticeSettings,
  "loop_enabled" | "loop_start_ms" | "loop_end_ms"
>;
interface LoopRange {
  start_ms: number;
  end_ms: number;
}

export const MIN_LOOP_MS = 500;
export const MIN_BPM = 30;
export const MAX_BPM = 300;

export function practiceLoop(
  settings: LoopSettings,
  duration: number,
): LoopRange | null {
  const start_ms = settings.loop_start_ms ?? 0;
  const end_ms = settings.loop_end_ms ?? duration;
  if (
    !settings.loop_enabled ||
    !Number.isFinite(start_ms) ||
    !Number.isFinite(end_ms) ||
    !Number.isFinite(duration) ||
    start_ms < 0 ||
    end_ms > duration ||
    end_ms - start_ms < MIN_LOOP_MS
  ) {
    return null;
  }
  return { start_ms, end_ms };
}

export function loopTarget(
  loop: LoopRange | null,
  time: number,
): number | null {
  if (loop && (time < loop.start_ms || time >= loop.end_ms))
    return loop.start_ms;
  return null;
}

function pulseLength({ bpm, beat_offset_ms, beats_per_bar }: Rhythm) {
  if (
    bpm === null ||
    !Number.isFinite(bpm) ||
    bpm < MIN_BPM ||
    bpm > MAX_BPM ||
    !Number.isFinite(beat_offset_ms) ||
    beat_offset_ms < 0 ||
    !Number.isInteger(beats_per_bar) ||
    beats_per_bar < 2
  ) {
    return 0;
  }
  return 60_000 / bpm;
}

export function beatAt(rhythm: Rhythm, time: number): number {
  const length = pulseLength(rhythm);
  const elapsed = time - rhythm.beat_offset_ms;
  if (!length || !Number.isFinite(elapsed) || elapsed < 0) return 0;
  return (Math.floor(elapsed / length) % rhythm.beats_per_bar) + 1;
}

export function beatGrid(
  settings: Rhythm & Pick<PracticeSettings, "show_grid">,
  duration: number,
  maxLines = 400,
): { time_ms: number; accent: boolean }[] {
  const length = pulseLength(settings);
  const span = duration - settings.beat_offset_ms;
  const limit = Math.floor(maxLines);
  if (
    !settings.show_grid ||
    !length ||
    !Number.isFinite(span) ||
    span <= 0 ||
    limit < 1 ||
    !Number.isFinite(limit)
  ) {
    return [];
  }
  const count = Math.ceil(span / length);
  const bar = settings.beats_per_bar;
  const stride = count > limit ? Math.ceil(count / (limit * bar)) * bar : 1;
  const lines: ReturnType<typeof beatGrid> = [];
  for (let index = 0; index < count; index += stride) {
    lines.push({
      time_ms: settings.beat_offset_ms + index * length,
      accent: index % bar === 0,
    });
  }
  return lines;
}

export function metronomeWindow(
  rhythm: Rhythm,
  time: number,
  rate: number,
  lookaheadSeconds: number,
  endMs: number,
): { index: number; delay_s: number; accent: boolean }[] {
  const length = pulseLength(rhythm);
  if (
    !length ||
    !Number.isFinite(rate) ||
    rate <= 0 ||
    !Number.isFinite(time) ||
    !Number.isFinite(lookaheadSeconds) ||
    lookaheadSeconds <= 0
  )
    return [];

  const mediaMsPerSecond = rate * 1000;
  const first = Math.max(0, Math.ceil((time - rhythm.beat_offset_ms) / length));
  const windowEnd = Math.min(endMs, time + lookaheadSeconds * mediaMsPerSecond);
  const pulses: ReturnType<typeof metronomeWindow> = [];
  for (let index = first; ; index += 1) {
    const pulseTime = rhythm.beat_offset_ms + index * length;
    if (!(pulseTime < windowEnd)) break;
    pulses.push({
      index,
      delay_s: (pulseTime - time) / mediaMsPerSecond,
      accent: index % rhythm.beats_per_bar === 0,
    });
  }
  return pulses;
}

export function tapTempo(
  previous: number[],
  time: number,
): { taps: number[]; bpm: number | null } {
  const sinceLast = time - (previous.at(-1) ?? -Infinity);
  if (sinceLast > 60_000 / MIN_BPM) return { taps: [time], bpm: null };
  if (sinceLast < 60_000 / MAX_BPM) return { taps: previous, bpm: null };

  const taps = [...previous.slice(-7), time];
  const gaps = taps
    .slice(1)
    .map((tap, index) => tap - taps[index])
    .sort((a, b) => a - b);
  if (gaps.length < 2) return { taps, bpm: null };
  const middle = Math.floor(gaps.length / 2);
  const period = (gaps[Math.ceil(gaps.length / 2) - 1] + gaps[middle]) / 2;
  return { taps, bpm: Math.round((60_000 / period) * 10) / 10 };
}
