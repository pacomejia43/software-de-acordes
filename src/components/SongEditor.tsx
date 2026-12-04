import { useState } from "react";
import { Music2, Plus, RotateCcw, Trash2, MapPin, X } from "lucide-react";
import type { ChordSegment, LyricSegment, LyricAnchor } from "../lib/types";
import { chordAnchor, chordWordText, wordSpans } from "../lib/chordSheet";

interface Props {
  duration: number;
  lyrics: LyricSegment[];
  chords: ChordSegment[];
  disabled: boolean;
  error: string | null;
  onLyrics: (s: LyricSegment[]) => void;
  onChords: (s: ChordSegment[]) => void;
  onReset: () => void;
}
export function SongEditor({
  duration,
  lyrics,
  chords,
  disabled,
  error,
  onLyrics,
  onChords,
  onReset,
}: Props) {
  const [tab, setTab] = useState<"lyrics" | "chords">("chords");
  const [anchorIndex, setAnchorIndex] = useState<number | null>(null);
  const patchChord = (i: number, patch: Partial<ChordSegment>) =>
    onChords(chords.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const patchLyric = (i: number, patch: Partial<LyricSegment>) => {
    onLyrics(
      lyrics.map((l, j) => (j === i ? { ...l, ...patch, words: [] } : l)),
    );
    if (patch.text !== undefined)
      onChords(
        chords.map((c) =>
          c.lyric_anchor?.lyric_index === i ? { ...c, lyric_anchor: null } : c,
        ),
      );
  };
  const end = (tab === "chords" ? chords : lyrics).at(-1)?.end_ms ?? 0;
  return (
    <section className="editor-card">
      <div className="editor-heading">
        <div>
          <h2>Editar</h2>
          <p>Tiempos en segundos.</p>
        </div>
        <button className="text-button" disabled={disabled} onClick={onReset}>
          <RotateCcw size={14} /> Usar resultado automático
        </button>
      </div>
      <div className="editor-tabs">
        <button
          className={tab === "chords" ? "selected" : ""}
          onClick={() => setTab("chords")}
        >
          Acordes <span>{chords.length}</span>
        </button>
        <button
          className={tab === "lyrics" ? "selected" : ""}
          onClick={() => setTab("lyrics")}
        >
          Letra <span>{lyrics.length}</span>
        </button>
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="editor-table">
        <div
          className={`editor-labels ${tab === "chords" ? "editor-chord-row" : ""}`}
        >
          <span>Inicio (s)</span>
          <span>Fin (s)</span>
          <span>{tab === "chords" ? "Acorde" : "Letra"}</span>
          {tab === "chords" && <span>Palabra</span>}
          <span />
        </div>
        {tab === "chords"
          ? chords.map((c, i) => (
              <div className="editor-row editor-chord-row" key={i}>
                <TimeInput
                  label={`Inicio del acorde ${i + 1}`}
                  value={c.start_ms}
                  disabled={disabled}
                  max={duration}
                  onChange={(start_ms) => patchChord(i, { start_ms })}
                />
                <TimeInput
                  label={`Fin del acorde ${i + 1}`}
                  value={c.end_ms}
                  disabled={disabled}
                  max={duration}
                  onChange={(end_ms) => patchChord(i, { end_ms })}
                />
                <input
                  className="text-input chord-input"
                  aria-label={`Acorde ${i + 1}`}
                  value={c.label}
                  disabled={disabled}
                  maxLength={64}
                  onChange={(e) =>
                    patchChord(i, {
                      label: e.target.value,
                      root: null,
                      quality: null,
                      score: 0,
                      evidence_kind: "manual",
                    })
                  }
                />
                <button
                  className="anchor-position-button"
                  disabled={disabled || !lyrics.length || c.label === "N"}
                  aria-label={`Posición del acorde ${i + 1}`}
                  onClick={() => setAnchorIndex(i)}
                >
                  <MapPin size={13} />
                  {(() => {
                    const word =
                      c.label === "N" ? null : chordWordText(c, lyrics);
                    return (
                      <span
                        className="anchor-word"
                        data-manual={c.lyric_anchor ? "true" : undefined}
                        title={
                          c.lyric_anchor
                            ? "Posición fijada a mano"
                            : "Posición automática; haz clic para elegir otra palabra"
                        }
                      >
                        {word ?? (c.label === "N" ? "—" : "Sin palabra")}
                      </span>
                    );
                  })()}
                </button>
                <button
                  className="icon-button danger-icon"
                  aria-label={`Eliminar acorde ${i + 1}`}
                  disabled={disabled}
                  onClick={() => onChords(chords.filter((_, j) => j !== i))}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))
          : lyrics.map((l, i) => (
              <div className="editor-row" key={i}>
                <TimeInput
                  label={`Inicio de letra ${i + 1}`}
                  value={l.start_ms}
                  disabled={disabled}
                  max={duration}
                  onChange={(start_ms) => patchLyric(i, { start_ms })}
                />
                <TimeInput
                  label={`Fin de letra ${i + 1}`}
                  value={l.end_ms}
                  disabled={disabled}
                  max={duration}
                  onChange={(end_ms) => patchLyric(i, { end_ms })}
                />
                <textarea
                  className="text-input"
                  aria-label={`Letra ${i + 1}`}
                  value={l.text}
                  disabled={disabled}
                  rows={2}
                  onChange={(e) => patchLyric(i, { text: e.target.value })}
                />
                <button
                  className="icon-button danger-icon"
                  aria-label={`Eliminar letra ${i + 1}`}
                  disabled={disabled}
                  onClick={() => {
                    onLyrics(lyrics.filter((_, j) => j !== i));
                    onChords(
                      chords.map((c) => {
                        const a = c.lyric_anchor;
                        if (!a) return c;
                        return {
                          ...c,
                          lyric_anchor:
                            a.lyric_index === i
                              ? null
                              : a.lyric_index > i
                                ? { ...a, lyric_index: a.lyric_index - 1 }
                                : a,
                        };
                      }),
                    );
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
        {!(tab === "chords" ? chords : lyrics).length && (
          <div className="editor-empty">
            <Music2 size={22} />
            <p>
              {tab === "chords"
                ? "Añade el primer acorde de la canción."
                : "Añade un segmento para escribir la letra."}
            </p>
          </div>
        )}
      </div>
      <button
        className="button small"
        disabled={disabled || end >= duration}
        title={
          end >= duration
            ? "Acorta el último intervalo para añadir otro."
            : undefined
        }
        onClick={() => {
          const nextEnd = Math.min(duration, end + 5000);
          if (tab === "chords")
            onChords([
              ...chords,
              {
                start_ms: end,
                end_ms: nextEnd,
                label: "C",
                root: null,
                quality: null,
                score: 0,
                evidence_kind: "manual",
                engine_version: "manual",
              },
            ]);
          else
            onLyrics([...lyrics, { start_ms: end, end_ms: nextEnd, text: "" }]);
        }}
      >
        <Plus size={15} /> Añadir {tab === "chords" ? "acorde" : "segmento"}
      </button>
      {anchorIndex !== null && chords[anchorIndex] && (
        <ChordAnchorPicker
          chord={chords[anchorIndex]}
          lyrics={lyrics}
          onClose={() => setAnchorIndex(null)}
          onChoose={(anchor) => {
            patchChord(anchorIndex, { lyric_anchor: anchor });
            setAnchorIndex(null);
          }}
        />
      )}
    </section>
  );
}

function ChordAnchorPicker({
  chord,
  lyrics,
  onChoose,
  onClose,
}: {
  chord: ChordSegment;
  lyrics: LyricSegment[];
  onChoose: (anchor: LyricAnchor | null) => void;
  onClose: () => void;
}) {
  const initial = chordAnchor(chord, lyrics);
  const [line, setLine] = useState(initial?.lyric_index ?? 0);
  const words = wordSpans(lyrics[line]?.text ?? "");
  return (
    <div className="modal-backdrop">
      <section
        className="dialog anchor-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="anchor-title"
      >
        <button
          className="dialog-close icon-button"
          aria-label="Cerrar posición"
          onClick={onClose}
        >
          <X size={19} />
        </button>

        <h2 id="anchor-title">¿Dónde va {chord.label}?</h2>
        <p>
          Elige la palabra sobre la que aparecerá el acorde. Puedes ajustar el
          momento del cambio con los tiempos del editor.
        </p>
        <label className="field-label">
          Frase de la canción
          <select
            className="text-input"
            aria-label="Frase para colocar el acorde"
            value={line}
            onChange={(e) => setLine(Number(e.target.value))}
          >
            {lyrics.map((l, i) => (
              <option key={i} value={i}>
                {i + 1}. {l.text.slice(0, 85)}
              </option>
            ))}
          </select>
        </label>
        <div className="anchor-word-picker">
          {words.map((w) => (
            <button
              key={w.start_char}
              className={
                initial?.lyric_index === line &&
                initial.char_index === w.start_char
                  ? "selected"
                  : ""
              }
              onClick={() =>
                onChoose({ lyric_index: line, char_index: w.start_char })
              }
            >
              <span>{chord.label}</span>
              <strong>{w.text}</strong>
            </button>
          ))}
        </div>
        <div className="dialog-footer">
          <button className="text-button" onClick={() => onChoose(null)}>
            <RotateCcw size={13} /> Usar posición automática
          </button>
          <button className="button" onClick={onClose}>
            Cancelar
          </button>
        </div>
      </section>
    </div>
  );
}
function TimeInput({
  label,
  value,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  disabled: boolean;
  onChange: (n: number) => void;
}) {
  return (
    <input
      className="text-input time-input"
      aria-label={label}
      type="number"
      min={0}
      max={max / 1000}
      step={0.1}
      value={Number.isFinite(value) ? value / 1000 : ""}
      disabled={disabled}
      onChange={(e) =>
        onChange(
          e.target.value === ""
            ? NaN
            : Math.round(Number(e.target.value) * 1000),
        )
      }
    />
  );
}
