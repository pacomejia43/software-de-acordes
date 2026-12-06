export type ChordQuality =
  | "major"
  | "minor"
  | "7"
  | "maj7"
  | "m7"
  | "6"
  | "m6"
  | "9"
  | "m9"
  | "maj9"
  | "add9"
  | "sus2"
  | "sus4"
  | "dim"
  | "dim7"
  | "aug";
type SixStrings = [number, number, number, number, number, number];
export interface GuitarVoicing {
  frets: SixStrings; // Sixth (low E) to first (high E); -1 muted, 0 open.
  fingers: SixStrings;
  barres: { fret: number; from: number; to: number }[];
}
export interface GuitarChord {
  id: string;
  label: string;
  name: string;
  root: number;
  quality: ChordQuality;
  voicings: GuitarVoicing[];
}
export const CHORD_ROOTS = [
  { id: "C", label: "C", name: "Do" },
  { id: "C#", label: "C# / Db", name: "Do sostenido / Re bemol" },
  { id: "D", label: "D", name: "Re" },
  { id: "D#", label: "Eb / D#", name: "Mi bemol / Re sostenido" },
  { id: "E", label: "E", name: "Mi" },
  { id: "F", label: "F", name: "Fa" },
  { id: "F#", label: "F# / Gb", name: "Fa sostenido / Sol bemol" },
  { id: "G", label: "G", name: "Sol" },
  { id: "G#", label: "Ab / G#", name: "La bemol / Sol sostenido" },
  { id: "A", label: "A", name: "La" },
  { id: "A#", label: "Bb / A#", name: "Si bemol / La sostenido" },
  { id: "B", label: "B", name: "Si" },
] as const;
export const CHORD_QUALITIES: {
  id: ChordQuality;
  label: string;
  suffix: string;
}[] = [
  { id: "major", label: "Mayor", suffix: "" },
  { id: "minor", label: "Menor", suffix: "m" },
  { id: "7", label: "Séptima", suffix: "7" },
  { id: "maj7", label: "Séptima mayor", suffix: "maj7" },
  { id: "m7", label: "Séptima menor", suffix: "m7" },
  { id: "6", label: "Sexta", suffix: "6" },
  { id: "m6", label: "Sexta menor", suffix: "m6" },
  { id: "9", label: "Novena", suffix: "9" },
  { id: "m9", label: "Novena menor", suffix: "m9" },
  { id: "maj9", label: "Novena mayor", suffix: "maj9" },
  { id: "add9", label: "Añadida 9", suffix: "add9" },
  { id: "sus2", label: "Suspendido 2", suffix: "sus2" },
  { id: "sus4", label: "Suspendido 4", suffix: "sus4" },
  { id: "dim", label: "Disminuido", suffix: "dim" },
  { id: "dim7", label: "Disminuido séptima", suffix: "dim7" },
  { id: "aug", label: "Aumentado", suffix: "aug" },
];

// Movable E and A families. Finger 1 holds the barre after transposition.
const families: Record<
  ChordQuality,
  // [forma con la tónica en la 6.ª, dedos, forma con la tónica en la 5.ª, dedos]
  [SixStrings, SixStrings, SixStrings?, SixStrings?]
> = {
  major: [
    [0, 2, 2, 1, 0, 0],
    [1, 3, 4, 2, 1, 1],
    [-1, 0, 2, 2, 2, 0],
    [0, 1, 2, 3, 4, 1],
  ],
  minor: [
    [0, 2, 2, 0, 0, 0],
    [1, 3, 4, 1, 1, 1],
    [-1, 0, 2, 2, 1, 0],
    [0, 1, 3, 4, 2, 1],
  ],
  "7": [
    [0, 2, 0, 1, 0, 0],
    [1, 3, 1, 2, 1, 1],
    [-1, 0, 2, 0, 2, 0],
    [0, 1, 3, 1, 4, 1],
  ],
  maj7: [
    [0, 2, 1, 1, 0, 0],
    [1, 4, 2, 3, 1, 1],
    [-1, 0, 2, 1, 2, 0],
    [0, 1, 3, 2, 4, 1],
  ],
  m7: [
    [0, 2, 0, 0, 0, 0],
    [1, 3, 1, 1, 1, 1],
    [-1, 0, 2, 0, 1, 0],
    [0, 1, 3, 1, 2, 1],
  ],
  "6": [
    [0, -1, 2, 1, 2, 0],
    [1, 0, 3, 2, 4, 1],
    [-1, 0, 2, 2, 2, 2],
    [0, 1, 3, 3, 3, 4],
  ],
  m6: [
    [0, -1, 2, 0, 2, 0],
    [1, 0, 3, 1, 4, 1],
    [-1, 0, -1, 2, 1, 2],
    [0, 1, 0, 3, 2, 4],
  ],
  "9": [
    [0, 2, 0, 1, 0, 2],
    [1, 3, 1, 2, 1, 4],
    [-1, 0, 2, 4, 2, 3],
    [0, 1, 3, 4, 2, 3],
  ],
  m9: [
    [0, 2, 0, 0, 0, 2],
    [1, 3, 1, 1, 1, 4],
    [-1, 0, -1, 4, 1, 3],
    [0, 1, 0, 4, 2, 3],
  ],
  maj9: [
    [0, 2, 1, 1, 0, 2],
    [1, 3, 2, 2, 1, 4],
    [-1, 0, -1, 4, 2, 4],
    [0, 1, 0, 3, 2, 4],
  ],
  add9: [
    [0, -1, 2, 1, 0, 2],
    [1, 0, 3, 2, 1, 4],
    [-1, 0, 2, 4, 2, 0],
    [0, 1, 2, 4, 3, 1],
  ],
  sus2: [
    [0, 2, 4, 4, 0, 0],
    [1, 2, 4, 4, 1, 1],
    [-1, 0, 2, 2, 0, 0],
    [0, 1, 3, 4, 1, 1],
  ],
  sus4: [
    [0, 2, 2, 2, 0, 0],
    [1, 2, 3, 4, 1, 1],
    [-1, 0, 2, 2, 3, 0],
    [0, 1, 2, 3, 4, 1],
  ],
  dim: [
    [0, 1, 2, 0, -1, -1],
    [1, 2, 4, 1, 0, 0],
    [-1, 0, 1, 2, 1, -1],
    [0, 1, 2, 4, 3, 0],
  ],
  dim7: [
    [0, 1, 2, 0, 2, -1],
    [1, 2, 3, 1, 4, 0],
    [-1, 0, 1, 2, 1, 2],
    [0, 1, 2, 3, 2, 4],
  ],
  aug: [
    [0, 3, 2, 1, 1, 0],
    [1, 4, 3, 2, 2, 1],
    [-1, 0, 3, 2, 2, 1],
    [0, 1, 4, 3, 3, 2],
  ],
};
const openShapes: Record<string, [SixStrings, SixStrings]> = {
  C: [
    [-1, 3, 2, 0, 1, 0],
    [0, 3, 2, 0, 1, 0],
  ],
  C7: [
    [-1, 3, 2, 3, 1, 0],
    [0, 3, 2, 4, 1, 0],
  ],
  Cmaj7: [
    [-1, 3, 2, 0, 0, 0],
    [0, 3, 2, 0, 0, 0],
  ],
  D: [
    [-1, -1, 0, 2, 3, 2],
    [0, 0, 0, 1, 3, 2],
  ],
  Dm: [
    [-1, -1, 0, 2, 3, 1],
    [0, 0, 0, 2, 3, 1],
  ],
  D7: [
    [-1, -1, 0, 2, 1, 2],
    [0, 0, 0, 2, 1, 3],
  ],
  Dmaj7: [
    [-1, -1, 0, 2, 2, 2],
    [0, 0, 0, 1, 2, 3],
  ],
  Dm7: [
    [-1, -1, 0, 2, 1, 1],
    [0, 0, 0, 2, 1, 1],
  ],
  E: [
    [0, 2, 2, 1, 0, 0],
    [0, 2, 3, 1, 0, 0],
  ],
  Em: [
    [0, 2, 2, 0, 0, 0],
    [0, 1, 2, 0, 0, 0],
  ],
  E7: [
    [0, 2, 0, 1, 0, 0],
    [0, 2, 0, 1, 0, 0],
  ],
  Emaj7: [
    [0, 2, 1, 1, 0, 0],
    [0, 3, 1, 2, 0, 0],
  ],
  Em7: [
    [0, 2, 0, 0, 0, 0],
    [0, 2, 0, 0, 0, 0],
  ],
  G: [
    [3, 2, 0, 0, 0, 3],
    [2, 1, 0, 0, 0, 3],
  ],
  G7: [
    [3, 2, 0, 0, 0, 1],
    [3, 2, 0, 0, 0, 1],
  ],
  Gmaj7: [
    [3, 2, 0, 0, 0, 2],
    [3, 2, 0, 0, 0, 1],
  ],
  A: [
    [-1, 0, 2, 2, 2, 0],
    [0, 0, 1, 2, 3, 0],
  ],
  Am: [
    [-1, 0, 2, 2, 1, 0],
    [0, 0, 2, 3, 1, 0],
  ],
  A7: [
    [-1, 0, 2, 0, 2, 0],
    [0, 0, 1, 0, 2, 0],
  ],
  Amaj7: [
    [-1, 0, 2, 1, 2, 0],
    [0, 0, 2, 1, 3, 0],
  ],
  Am7: [
    [-1, 0, 2, 0, 1, 0],
    [0, 0, 2, 0, 1, 0],
  ],
};
function movable(
  frets: SixStrings,
  fingers: SixStrings,
  offset: number,
): GuitarVoicing {
  const shifted = frets.map((f) => (f < 0 ? -1 : f + offset)) as SixStrings;
  // La cejilla cubre las cuerdas seguidas que quedan en el traste de la tónica,
  // sin pasar por una cuerda sin tocar.
  const zeros = frets.flatMap((f, s) => (f === 0 ? [s] : []));
  const from = zeros[0];
  let to = from;
  while (to < 5 && frets[to + 1] >= 0 && zeros.some((z) => z > to)) to++;
  to = Math.max(...zeros.filter((z) => z <= to), from);
  return {
    frets: shifted,
    fingers: fingers.map((f, s) => (shifted[s] <= 0 ? 0 : f)) as SixStrings,
    barres:
      offset && zeros.length > 1 && to > from
        ? [{ fret: offset, from, to }]
        : [],
  };
}
export const GUITAR_CHORDS: GuitarChord[] = CHORD_ROOTS.flatMap((root, pitch) =>
  CHORD_QUALITIES.map((quality) => {
    const id = root.id + quality.suffix;
    const [eFrets, eFingers, aFrets, aFingers] = families[quality.id];
    const shapes = [movable(eFrets, eFingers, (pitch - 4 + 12) % 12)];
    if (aFrets && aFingers)
      shapes.push(movable(aFrets, aFingers, (pitch - 9 + 12) % 12));
    const open = openShapes[id];
    const voicings: GuitarVoicing[] = open
      ? [
          {
            frets: open[0],
            fingers: open[1],
            barres: id === "Dm7" ? [{ fret: 1, from: 4, to: 5 }] : [],
          },
        ]
      : [];
    // Keep the lowest useful positions first, and avoid duplicate open shapes.
    for (const shape of shapes.sort(
      (a, b) => Math.max(...a.frets) - Math.max(...b.frets),
    )) {
      if (!voicings.some((v) => v.frets.join() === shape.frets.join()))
        voicings.push(shape);
    }
    return {
      id,
      label: root.label.split(" / ")[0] + quality.suffix,
      name: `${root.name.split(" / ")[0]} ${quality.label.toLowerCase()}`,
      root: pitch,
      quality: quality.id,
      voicings,
    };
  }),
);

export function findGuitarChord(label: string): GuitarChord | undefined {
  const match = label
    .trim()
    .replaceAll("♯", "#")
    .replaceAll("♭", "b")
    .replace(/\s+(sostenido|bemol)\b/gi, (_, word: string) =>
      word.toLowerCase() === "sostenido" ? "#" : "b",
    )
    .match(/^(sol|do|re|mi|fa|la|si|[a-g])([#b]?)(.*)$/i);
  if (!match) return;
  const roots: Record<string, number> = {
    c: 0,
    d: 2,
    e: 4,
    f: 5,
    g: 7,
    a: 9,
    b: 11,
    do: 0,
    re: 2,
    mi: 4,
    fa: 5,
    sol: 7,
    la: 9,
    si: 11,
  };
  const pitch =
    (roots[match[1].toLowerCase()] +
      (match[2] === "#" ? 1 : match[2].toLowerCase() === "b" ? -1 : 0) +
      12) %
    12;
  const suffix = match[3].trim().replace(/^:/, "").trim();
  const aliases: Record<string, ChordQuality> = {
    "": "major",
    M: "major",
    maj: "major",
    major: "major",
    mayor: "major",
    m: "minor",
    min: "minor",
    minor: "minor",
    menor: "minor",
    "-": "minor",
    "7": "7",
    dom7: "7",
    M7: "maj7",
    maj7: "maj7",
    m7: "m7",
    min7: "m7",
    "6": "6",
    maj6: "6",
    m6: "m6",
    min6: "m6",
    "9": "9",
    dom9: "9",
    m9: "m9",
    min9: "m9",
    M9: "maj9",
    maj9: "maj9",
    add9: "add9",
    add2: "add9",
    sus2: "sus2",
    sus4: "sus4",
    sus: "sus4",
    dim: "dim",
    "°": "dim",
    dim7: "dim7",
    "°7": "dim7",
    aug: "aug",
    "+": "aug",
  };
  const quality =
    aliases[
      suffix === "M" || suffix === "M7" || suffix === "M9"
        ? suffix
        : suffix.toLowerCase()
    ];
  return quality
    ? GUITAR_CHORDS.find((c) => c.root === pitch && c.quality === quality)
    : undefined;
}

export function songChordLabels(labels: string[]): string[] {
  const seen = new Set<string>();
  return labels
    .map((label) => label.trim())
    .filter((label) => {
      if (!label || label === "N") return false;
      const id = findGuitarChord(label)?.id ?? label;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
}
