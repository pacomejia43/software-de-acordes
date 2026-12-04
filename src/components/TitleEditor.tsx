import { useRef } from "react";

/** Campo para renombrar una canción: Enter guarda, Esc cancela. */
export function TitleEditor({
  title,
  className,
  onCommit,
  onCancel,
}: {
  title: string;
  className?: string;
  onCommit: (title: string) => void;
  onCancel: () => void;
}) {
  const done = useRef(false);
  const finish = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    if (value !== null && value.trim() && value.trim() !== title)
      onCommit(value.trim());
    else onCancel();
  };
  return (
    <input
      className={`title-editor ${className ?? ""}`}
      aria-label="Título de la canción"
      defaultValue={title}
      maxLength={200}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(e.currentTarget.value);
        if (e.key === "Escape") finish(null);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}
