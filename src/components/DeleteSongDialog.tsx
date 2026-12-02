import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Trash2 } from "lucide-react";

export function DeleteSongDialog({
  title,
  dirty,
  onClose,
  onConfirm,
}: {
  title: string;
  dirty: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
      else
        (
          document.querySelector<HTMLElement>(
            '[aria-label="Buscar canción"]',
          ) ?? document.querySelector<HTMLElement>(".app-title")
        )?.focus();
    };
  }, []);
  const confirm = async () => {
    if (deleting) return;
    setDeleting(true);
    setError("");
    try {
      await onConfirm();
    } catch (e) {
      setError(String(e));
    } finally {
      setDeleting(false);
    }
  };
  return (
    <dialog
      ref={dialog}
      className="dialog delete-song-dialog"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delete-song-heading"
      aria-describedby="delete-song-description"
      onCancel={(e) => {
        e.preventDefault();
        if (!deleting) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Tab") return;
        const controls = [
          ...e.currentTarget.querySelectorAll<HTMLButtonElement>(
            "button:not([disabled])",
          ),
        ];
        const first = controls[0],
          last = controls.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }}
    >
      <h2 id="delete-song-heading">Eliminar canción</h2>
      <p className="delete-song-title">
        <strong>{title}</strong>
      </p>
      <div id="delete-song-description">
        <p>
          Se eliminará de tu biblioteca junto con su audio, letra, acordes e
          historial. Tu archivo original se conserva.
        </p>
        {dirty && (
          <p className="delete-unsaved">
            También se descartarán los cambios sin guardar.
          </p>
        )}
      </div>
      {error && (
        <p className="delete-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-footer">
        <button
          ref={cancel}
          className="button"
          disabled={deleting}
          onClick={onClose}
        >
          Cancelar
        </button>
        <button
          className="button danger"
          disabled={deleting}
          onClick={() => void confirm()}
        >
          {deleting ? (
            <LoaderCircle size={18} className="spin" />
          ) : (
            <Trash2 size={18} />
          )}
          {deleting ? "Eliminando…" : "Eliminar"}
        </button>
      </div>
    </dialog>
  );
}
