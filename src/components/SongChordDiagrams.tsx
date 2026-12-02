import { findGuitarChord, songChordLabels } from "../lib/guitarChords";
import type { ChordSegment } from "../lib/types";
import { ChordDiagram } from "./ChordDiagram";

export function SongChordDiagrams({
  chords,
  activeLabel,
  onOpen,
}: {
  chords: ChordSegment[];
  activeLabel?: string;
  onOpen: (label?: string) => void;
}) {
  const labels = songChordLabels(chords.map((c) => c.label));
  if (!labels.length) return null;
  const activeId = findGuitarChord(activeLabel ?? "")?.id;
  return (
    <details className="song-chord-diagrams">
      <summary>Acordes de la canción</summary>
      <div className="song-diagram-row">
        {labels.map((label) => {
          const chord = findGuitarChord(label);
          return (
            <button
              key={label}
              className={`song-diagram-button ${chord && chord.id === activeId ? "active" : ""}`}
              aria-label={`Cómo tocar ${label}`}
              onClick={() => onOpen(label)}
            >
              {chord ? (
                <ChordDiagram label={label} voicing={chord.voicings[0]} />
              ) : (
                <span className="missing-chord-diagram">
                  <strong>{label}</strong>
                  <span>Sin diagrama</span>
                </span>
              )}
            </button>
          );
        })}
        <button
          className="text-button all-chords-button"
          onClick={() => onOpen()}
        >
          Ver banco
        </button>
      </div>
    </details>
  );
}
