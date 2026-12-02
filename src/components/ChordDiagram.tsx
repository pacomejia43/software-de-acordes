import { useId } from "react";
import type { GuitarVoicing } from "../lib/guitarChords";

export function ChordDiagram({
  label,
  voicing,
}: {
  label: string;
  voicing: GuitarVoicing;
}) {
  const id = useId();
  const positive = voicing.frets.filter((f) => f > 0);
  const first = Math.max(...positive) > 5 ? Math.min(...positive) : 1;
  const x = (s: number) => 25 + s * 14;
  const y = (fret: number) => 43 + (fret - first + 0.5) * 18;
  const strings = [
    "sexta",
    "quinta",
    "cuarta",
    "tercera",
    "segunda",
    "primera",
  ];
  const description = voicing.frets
    .map(
      (f, s) =>
        `${strings[s]} cuerda: ${f < 0 ? "no tocar" : f === 0 ? "al aire" : `traste ${f}, dedo ${voicing.fingers[s]}`}`,
    )
    .join("; ");
  return (
    <svg
      className="chord-diagram"
      viewBox="0 0 120 162"
      role="img"
      aria-labelledby={`${id}-title ${id}-description`}
    >
      <title id={`${id}-title`}>{`${label}, diagrama de guitarra`}</title>
      <desc id={`${id}-description`}>
        {description}.{" "}
        {voicing.barres.map((b) => `Cejilla en traste ${b.fret}.`).join(" ")}
      </desc>
      <text x="60" y="18" textAnchor="middle" className="diagram-label">
        {label}
      </text>
      {voicing.frets.map((f, s) =>
        f <= 0 ? (
          <text
            key={s}
            x={x(s)}
            y="35"
            textAnchor="middle"
            className="diagram-marker"
          >
            {f < 0 ? "×" : "○"}
          </text>
        ) : null,
      )}
      {Array.from({ length: 6 }, (_, i) => (
        <line
          key={`f${i}`}
          x1={x(0)}
          x2={x(5)}
          y1={43 + i * 18}
          y2={43 + i * 18}
          stroke="currentColor"
          strokeWidth={i === 0 && first === 1 ? 3.5 : 1}
        />
      ))}
      {Array.from({ length: 6 }, (_, s) => (
        <line
          key={`s${s}`}
          x1={x(s)}
          x2={x(s)}
          y1="43"
          y2="133"
          stroke="currentColor"
          strokeWidth={1.15 - s * 0.08}
        />
      ))}
      {first > 1 && (
        <text x="3" y="57" className="diagram-fret">
          {first}fr
        </text>
      )}
      {voicing.barres.map((b, i) => (
        <line
          key={i}
          data-barre={b.fret}
          x1={x(b.from)}
          x2={x(b.to)}
          y1={y(b.fret)}
          y2={y(b.fret)}
          stroke="currentColor"
          strokeWidth="8"
          strokeLinecap="round"
        />
      ))}
      {voicing.frets.map((f, s) =>
        f > 0 ? (
          <circle
            key={s}
            data-string={6 - s}
            data-fret={f}
            cx={x(s)}
            cy={y(f)}
            r="4.4"
            fill="currentColor"
          />
        ) : null,
      )}
      {voicing.fingers.map((finger, s) =>
        finger ? (
          <text
            key={s}
            x={x(s)}
            y="151"
            textAnchor="middle"
            className="diagram-finger"
          >
            {finger}
          </text>
        ) : null,
      )}
    </svg>
  );
}
