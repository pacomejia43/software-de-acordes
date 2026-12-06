import { useEffect, useRef, useState } from "react";
import { Lock, LockOpen, Palette, Pencil } from "lucide-react";
import { hexToHsv, hsvToHex } from "../lib/color";
import { ColorPicker } from "./ColorPicker";

/** Matices de cristal que se pueden elegir para una pista. */
export const SONG_HUES = [4, 28, 48, 88, 150, 178, 204, 232, 268, 316].map(
  (h) => hsvToHex({ h, s: 0.42, v: 0.92 }),
);

/** Menú de clic derecho sobre el título de una pista: color, nombre y candado. */
export function SongMenu({
  x,
  y,
  color,
  shown,
  locked,
  onColor,
  onRename,
  onLock,
  onClose,
}: {
  x: number;
  y: number;
  /** Color elegido (#rrggbb) o null si es automático. */
  color: string | null;
  /** Color con que se ve ahora la pista, para abrir el selector. */
  shown: string;
  locked: boolean;
  onColor: (hex: string | null) => void;
  onRename: () => void;
  onLock: (locked: boolean) => void;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState(color ?? shown);
  useEffect(() => {
    const away = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("contextmenu", away, true);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("contextmenu", away, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);
  return (
    <div
      ref={root}
      className="song-menu"
      role="menu"
      aria-label="Opciones de la pista"
      style={{
        left: Math.min(x, window.innerWidth - 232),
        top: Math.max(
          8,
          Math.min(y, window.innerHeight - (custom ? 530 : 230)),
        ),
      }}
    >
      <p>Color de la pista</p>
      <div className="song-menu-swatches" aria-label="Color de la pista">
        {SONG_HUES.map((hex) => (
          <button
            key={hex}
            role="menuitemradio"
            aria-checked={color === hex}
            aria-label={`Color ${hex}`}
            disabled={locked}
            className={color === hex ? "selected" : ""}
            style={{ ["--hue" as string]: hexToHsv(hex)?.h }}
            onClick={() => {
              onColor(hex);
              onClose();
            }}
          />
        ))}
        <button
          role="menuitemradio"
          aria-checked={color === null}
          className={`auto ${color === null ? "selected" : ""}`}
          disabled={locked}
          onClick={() => {
            onColor(null);
            onClose();
          }}
        >
          Auto
        </button>
      </div>
      <button
        role="menuitem"
        aria-expanded={custom}
        disabled={locked}
        onClick={() => setCustom((open) => !open)}
      >
        <Palette size={15} /> Otro color…
      </button>
      {custom && (
        <>
          <ColorPicker value={draft} disabled={locked} onChange={setDraft} />
          <div className="cp-actions">
            <button type="button" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="primary"
              disabled={locked}
              onClick={() => {
                onColor(draft);
                onClose();
              }}
            >
              Aceptar
            </button>
          </div>
        </>
      )}
      <button
        role="menuitem"
        disabled={locked}
        onClick={() => {
          onRename();
          onClose();
        }}
      >
        <Pencil size={15} /> Cambiar nombre
      </button>
      <button
        role="menuitem"
        onClick={() => {
          onLock(!locked);
          onClose();
        }}
      >
        {locked ? <LockOpen size={15} /> : <Lock size={15} />}{" "}
        {locked ? "Quitar candado" : "Bloquear pista"}
      </button>
      {locked && (
        <small>
          Con candado nadie puede cambiar letra, acordes, tono, nombre ni color.
        </small>
      )}
    </div>
  );
}
