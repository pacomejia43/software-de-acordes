interface Size {
  width: number;
  height: number;
}
interface Rect extends Size {
  left: number;
  top: number;
}

export function chordPreviewPosition(
  anchor: Rect,
  card: Size,
  viewport: Size,
): { left: number; top: number } {
  const margin = 8,
    gap = 8;
  const above = anchor.top - margin - gap;
  const below = viewport.height - anchor.top - anchor.height - margin - gap;
  const top =
    above >= card.height || above > below
      ? anchor.top - card.height - gap
      : anchor.top + anchor.height + gap;
  return {
    left: Math.max(
      margin,
      Math.min(
        anchor.left + anchor.width / 2 - card.width / 2,
        viewport.width - card.width - margin,
      ),
    ),
    top: Math.max(
      margin,
      Math.min(top, viewport.height - card.height - margin),
    ),
  };
}
