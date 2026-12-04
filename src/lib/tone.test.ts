import { expect, it } from "vitest";
import { clampShift, formatTone } from "./tone";
it("formats semitones as tones", () => {
  expect(formatTone(0)).toBe("Original");
  expect(formatTone(1)).toBe("+½ tono");
  expect(formatTone(2)).toBe("+1 tono");
  expect(formatTone(3)).toBe("+1½ tonos");
  expect(formatTone(-4)).toBe("−2 tonos");
  expect(formatTone(-1)).toBe("−½ tono");
});
it("keeps the shift within an octave", () => {
  expect(clampShift(14)).toBe(12);
  expect(clampShift(-20)).toBe(-12);
  expect(clampShift(3.4)).toBe(3);
});
