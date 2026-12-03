import { useState } from "react";
import { api } from "./api";

export function PinGate({ onDone }: { onDone: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <main className="screen picker">
      <form
        className="pin"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api.login(pin);
            onDone();
          } catch (err) {
            setError((err as Error).message);
            setPin("");
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1>PIN de la banda</h1>
        <p className="hint">Se pide una sola vez en cada dispositivo.</p>
        <input
          type="password"
          autoComplete="current-password"
          aria-label="PIN de la banda"
          value={pin}
          autoFocus
          onChange={(e) => setPin(e.target.value)}
        />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary wide" disabled={busy || !pin}>
          Entrar
        </button>
      </form>
    </main>
  );
}
