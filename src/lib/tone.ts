export const MAX_SHIFT = 12;
export const clampShift = (semitones: number) =>
  Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, Math.round(semitones)));
/** Semitonos → «+1 tono», «−½ tono», «Original»… (1 tono = 2 semitonos). */
export function formatTone(semitones: number): string {
  if (!semitones) return "Original";
  const sign = semitones > 0 ? "+" : "−";
  const abs = Math.abs(semitones);
  const whole = Math.floor(abs / 2);
  const half = abs % 2 ? "½" : "";
  const amount = `${whole || ""}${half}` || "0";
  return `${sign}${amount} ${whole === 0 && half ? "tono" : whole === 1 && !half ? "tono" : "tonos"}`;
}
