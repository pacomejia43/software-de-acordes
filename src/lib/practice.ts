import type { PracticeSettings } from "./types";
export function practiceKey(settings: PracticeSettings): string {
  return JSON.stringify([
    settings.transpose,
    settings.capo,
    settings.prefer_flats,
    settings.bpm,
    settings.beats_per_bar,
    settings.beat_unit,
    settings.beat_offset_ms,
    settings.show_grid,
    settings.metronome_enabled,
    settings.loop_start_ms,
    settings.loop_end_ms,
    settings.loop_enabled,
    settings.markers.map(({ id, start_ms, title }) => [id, start_ms, title]),
    (settings.notes ?? []).map(({ id, start_ms, text }) => [
      id,
      start_ms,
      text,
    ]),
  ]);
}
export function auditionRange(
  chord: { start_ms: number; end_ms: number },
  duration: number,
): { start_ms: number; end_ms: number } | null {
  if (!Number.isFinite(duration) || duration < 500) return null;
  const start_ms = Math.max(0, Math.min(chord.start_ms - 400, duration - 500));
  return {
    start_ms,
    end_ms: Math.min(duration, Math.max(chord.end_ms + 400, start_ms + 500)),
  };
}
export function defaultPractice(): PracticeSettings {
  return {
    transpose: 0,
    capo: 0,
    prefer_flats: false,
    bpm: null,
    beats_per_bar: 4,
    beat_unit: 4,
    beat_offset_ms: 0,
    show_grid: true,
    metronome_enabled: false,
    loop_start_ms: null,
    loop_end_ms: null,
    loop_enabled: false,
    markers: [],
    notes: [],
  };
}
