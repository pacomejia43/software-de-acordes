import { useEffect, useRef } from "react";

export function DiscardChangesDialog({
  onAnswer,
}: {
  onAnswer: (discard: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    keep.current?.focus();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="dialog delete-song-dialog"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="discard-changes-heading"
      aria-describedby="discard-changes-description"
      onCancel={(event) => {
        event.preventDefault();
        onAnswer(false);
      }}
    >
      <h2 id="discard-changes-heading">Cambios sin guardar</h2>
      <p id="discard-changes-description">
        Hay cambios sin guardar. ¿Quieres descartarlos para continuar?
      </p>
      <div className="dialog-footer">
        <button ref={keep} className="button" onClick={() => onAnswer(false)}>
          Conservar cambios
        </button>
        <button className="button danger" onClick={() => onAnswer(true)}>
          Descartar cambios
        </button>
      </div>
    </dialog>
  );
}
