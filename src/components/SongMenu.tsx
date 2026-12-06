import { useEffect, useRef } from "react";
import { Lock, LockOpen, Pencil } from "lucide-react";

/** Matices de cristal que se pueden elegir para una pista. */
export const SONG_HUES = [4, 28, 48, 88, 150, 178, 204, 232, 268, 316];

/** Menú de clic derecho sobre el título de una pista: color, nombre y candado. */
export function SongMenu({
  x,
  y,
  color,
  locked,
  onColor,
  onRename,
  onLock,
  onClose,
}: {
  x: number;
  y: number;
  color: number | null;
  locked: boolean;
  onColor: (hue: number | null) => void;
  onRename: () => void;
  onLock: (locked: boolean) => void;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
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
        top: Math.min(y, window.innerHeight - 200),
      }}
    >
      <p>Color de la pista</p>
      <div className="song-menu-swatches" aria-label="Color de la pista">
        {SONG_HUES.map((hue) => (
          <button
            key={hue}
            role="menuitemradio"
            aria-checked={color === hue}
            aria-label={`Color ${hue}`}
            disabled={locked}
            className={color === hue ? "selected" : ""}
            style={{ ["--hue" as string]: hue }}
            onClick={() => {
              onColor(hue);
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
