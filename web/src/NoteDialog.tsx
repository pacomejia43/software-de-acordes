import { useState } from "react";
import type { Note, NoteKind, Role } from "../shared/model";
import { NOTE_KINDS } from "../shared/model";
import { KIND_LABEL, ROLE_CONFIG } from "./roles";

export type NoteDraft = Pick<Note, "kind" | "text" | "shared" | "at_ms"> & {
  existing?: Note;
};

export function NoteDialog({
  role,
  draft,
  busy,
  error,
  onSave,
  onDelete,
  onClose,
}: {
  role: Role;
  draft: NoteDraft;
  busy: boolean;
  error: string | null;
  onSave: (value: NoteDraft) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const own = !draft.existing || draft.existing.role === role;
  const [kind, setKind] = useState<NoteKind>(draft.kind);
  const [text, setText] = useState(draft.text);
  const [shared, setShared] = useState(draft.shared);
  const kinds = NOTE_KINDS.filter(
    (k) => own && (ROLE_CONFIG[role].kinds.includes(k) || k === draft.kind),
  );
  return (
    <div className="backdrop" onClick={onClose}>
      <form
        className="dialog"
        role="dialog"
        aria-label={draft.existing ? "Nota" : "Nueva nota"}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (own && text.trim()) onSave({ ...draft, kind, text: text.trim(), shared });
        }}
      >
        <h2>{draft.existing ? "Nota" : "Nueva nota"}</h2>
        {!own && draft.existing && (
          <p className="hint">
            De {ROLE_CONFIG[draft.existing.role].label}; solo ese rol puede editarla.
          </p>
        )}
        <div className="kinds" role="radiogroup" aria-label="Tipo">
          {kinds.length ? (
            kinds.map((k) => (
              <button
                type="button"
                key={k}
                role="radio"
                aria-checked={kind === k}
                className={kind === k ? "chip on" : "chip"}
                onClick={() => setKind(k)}
              >
                {KIND_LABEL[k]}
              </button>
            ))
          ) : (
            <span className="chip on">{KIND_LABEL[kind]}</span>
          )}
        </div>
        <textarea
          value={text}
          maxLength={500}
          readOnly={!own}
          autoFocus
          rows={3}
          placeholder={
            kind === "efecto"
              ? "Ej. Efecto 12"
              : kind === "banco"
                ? "Ej. Banco B · Pad 04"
                : "Ej. Corte seco en el 4"
          }
          onChange={(e) => setText(e.target.value)}
        />
        {own && (
          <label className="check">
            <input
              type="checkbox"
              checked={shared}
              onChange={(e) => setShared(e.target.checked)}
            />
            Visible para la banda (si corresponde a su rol)
          </label>
        )}
        {error && <p className="error">{error}</p>}
        <div className="actions">
          {own && draft.existing && onDelete && (
            <button type="button" className="danger" disabled={busy} onClick={onDelete}>
              Borrar
            </button>
          )}
          <button type="button" onClick={onClose}>
            {own ? "Cancelar" : "Cerrar"}
          </button>
          {own && (
            <button type="submit" className="primary" disabled={busy || !text.trim()}>
              Guardar
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
