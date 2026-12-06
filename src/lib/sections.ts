import type { ChordSegment, LyricSegment } from "./types";

/** Partes instrumentales que se pueden añadir a la hoja. */
export const SECTION_KINDS = [
  { id: "INTRO", label: "Intro" },
  { id: "SOLO", label: "Solo" },
  { id: "CORTE", label: "Corte" },
  { id: "RIFF", label: "Riff" },
  { id: "INTERLUDIO", label: "Interludio" },
  { id: "PUENTE", label: "Puente" },
  { id: "OUTRO", label: "Outro" },
  { id: "INSTRUMENTAL", label: "Instrumental" },
] as const;

/**
 * Añade una parte con nombre: un encabezado y una fila de «♪» donde se
 * colocan los acordes. Los acordes que ya suenan en ese tramo caen sobre ellas.
 * Devuelve un mensaje de error si el tramo se cruza con la letra.
 */
export function insertSection(
  lyrics: LyricSegment[],
  chords: ChordSegment[],
  kind: string,
  start_ms: number,
  end_ms: number,
  duration_ms: number,
): { lyrics: LyricSegment[]; index: number } | string {
  if (
    !Number.isFinite(start_ms) ||
    !Number.isFinite(end_ms) ||
    start_ms < 0 ||
    end_ms > duration_ms ||
    end_ms - start_ms < 500
  )
    return "Indica un tramo válido dentro de la canción (mínimo medio segundo).";
  if (lyrics.some((l) => l.start_ms < end_ms && l.end_ms > start_ms))
    return "Ese tramo se cruza con la letra. Elige un hueco sin letra.";
  const same = lyrics.filter((l) =>
    new RegExp(`^${kind}(\\s+\\d+)?$`).test(l.text.split("\n")[0].trim()),
  ).length;
  const heading = same ? `${kind} ${same + 1}` : kind;
  const inside = chords.filter(
    (c) => c.label !== "N" && c.start_ms >= start_ms && c.start_ms < end_ms,
  ).length;
  const notes = Math.max(4, Math.min(16, inside));
  const segment: LyricSegment = {
    text: `${heading}\n${Array(notes).fill("♪").join(" ")}`,
    start_ms: Math.round(start_ms),
    end_ms: Math.round(end_ms),
  };
  const next = [...lyrics, segment].sort((a, b) => a.start_ms - b.start_ms);
  return { lyrics: next, index: next.indexOf(segment) };
}
