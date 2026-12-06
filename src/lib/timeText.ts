/** Tiempo como lo muestra el reproductor (m:ss), con décimas para ser exacto: 1:44.9 */
export function formatTime(ms: number): string {
  const tenths = Math.max(0, Math.floor(ms / 100));
  const total = Math.floor(tenths / 10);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}.${tenths % 10}`;
}

/**
 * Lee "1:44", "1:44.9", "1:44,9" o segundos sueltos ("104.9"). Devuelve
 * milisegundos, o null si no es un tiempo válido.
 */
export function parseTime(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  const match = /^(?:(\d+):)?(\d+)(?:\.(\d{1,3}))?$/.exec(clean);
  if (!match) return null;
  const minutes = match[1] === undefined ? 0 : Number(match[1]);
  const seconds = Number(match[2]);
  if (match[1] !== undefined && seconds >= 60) return null;
  const fraction = match[3] ? Number(match[3].padEnd(3, "0")) : 0;
  return (minutes * 60 + seconds) * 1000 + fraction;
}
