export interface Hsv {
  h: number; // 0–360
  s: number; // 0–1
  v: number; // 0–1
}

export function hexToHsv(hex: string): Hsv | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: h * 60, s: max ? d / max : 0, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return (
    "#" +
    [f(5), f(3), f(1)]
      .map((x) =>
        Math.round(x * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

/**
 * Matiz y intensidad (0–1.25) con que el tema de cristal pinta una pista:
 * los grises quedan grises y los colores vivos, vivos.
 */
export function tintVars(hex: string): { hue: number; sat: number } | null {
  const c = hexToHsv(hex);
  if (!c) return null;
  const light = c.v * (1 - c.s / 2);
  const sl =
    light === 0 || light === 1 ? 0 : (c.v - light) / Math.min(light, 1 - light);
  return { hue: Math.round(c.h), sat: Math.max(0, Math.min(1.25, sl / 0.8)) };
}
