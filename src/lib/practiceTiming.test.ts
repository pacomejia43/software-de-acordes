import { describe, expect, it } from "vitest";
import {
  beatAt,
  beatGrid,
  loopTarget,
  metronomeWindow,
  practiceLoop,
  tapTempo,
} from "./practiceTiming";

const rhythm = {
  bpm: 120,
  beat_offset_ms: 250,
  beats_per_bar: 3,
  show_grid: true,
};
const loop = { loop_start_ms: 1000, loop_end_ms: 1500, loop_enabled: true };

describe("practice loop", () => {
  it("uses a half-open range with at least half a second of playback", () => {
    const range = practiceLoop(loop, 2000);
    expect(range).toEqual({ start_ms: 1000, end_ms: 1500 });
    expect(loopTarget(range, 1000)).toBeNull();
    expect(loopTarget(range, 1499)).toBeNull();
    expect(loopTarget(range, 1500)).toBe(1000);
    expect(loopTarget(range, 300)).toBe(1000);
    expect(practiceLoop({ ...loop, loop_end_ms: 1499 }, 2000)).toBeNull();
    expect(practiceLoop(loop, 1499)).toBeNull();
    expect(practiceLoop({ ...loop, loop_enabled: false }, 2000)).toBeNull();
  });

  it("uses song boundaries for absent marks, including a loop ending at the media end", () => {
    const range = practiceLoop(
      { ...loop, loop_start_ms: null, loop_end_ms: null },
      2000,
    );
    expect(range).toEqual({ start_ms: 0, end_ms: 2000 });
    expect(loopTarget(range, 2000)).toBe(0);
  });
});

describe("pulse timeline", () => {
  it("starts at the first marked pulse and accents the bar's first beat", () => {
    expect(beatAt(rhythm, 249)).toBe(0);
    expect(beatAt(rhythm, 250)).toBe(1);
    expect(beatAt(rhythm, 1249)).toBe(2);
    expect(beatAt(rhythm, 1750)).toBe(1);
    expect(beatGrid(rhythm, 2000)).toEqual([
      { time_ms: 250, accent: true },
      { time_ms: 750, accent: false },
      { time_ms: 1250, accent: false },
      { time_ms: 1750, accent: true },
    ]);
  });

  it("bounds dense grids while retaining bar accents", () => {
    const lines = beatGrid({ ...rhythm, bpm: 300 }, 3_600_000, 10);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.length).toBeLessThanOrEqual(10);
    expect(lines.every((line) => line.accent)).toBe(true);
    expect(beatGrid({ ...rhythm, show_grid: false }, 2000)).toEqual([]);
    expect(beatGrid({ ...rhythm, bpm: null }, 2000)).toEqual([]);
  });

  it("converts media phase to audio-clock delay at the current speed", () => {
    expect(metronomeWindow(rhythm, 1200, 0.5, 0.15, 2000)).toEqual([
      { index: 2, delay_s: 0.1, accent: false },
    ]);
    expect(metronomeWindow(rhythm, 1200, 2, 0.15, 2000)).toEqual([
      { index: 2, delay_s: 0.025, accent: false },
    ]);
    expect(metronomeWindow(rhythm, 1610, 1, 0.15, 1750)).toEqual([]);
    expect(metronomeWindow(rhythm, 1610, 0, 0.15, 2000)).toEqual([]);
  });
});

describe("tap tempo", () => {
  it("uses the median of recent intervals once there are at least three taps", () => {
    expect(tapTempo([0], 500)).toEqual({ taps: [0, 500], bpm: null });
    expect(tapTempo([0, 490, 1000, 1499], 2199)).toEqual({
      taps: [0, 490, 1000, 1499, 2199],
      bpm: 118.9,
    });
  });

  it("resets after a long gap and ignores a tap outside the fastest interval", () => {
    expect(tapTempo([100, 600, 1100], 3600)).toEqual({
      taps: [3600],
      bpm: null,
    });
    expect(tapTempo([100, 600, 1100], 1150)).toEqual({
      taps: [100, 600, 1100],
      bpm: null,
    });
  });
});
