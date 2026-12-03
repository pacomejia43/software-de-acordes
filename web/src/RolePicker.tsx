import { ROLES, type Role } from "../shared/model";
import { ROLE_CONFIG } from "./roles";

export function RolePicker({
  current,
  onPick,
}: {
  current: Role | null;
  onPick: (role: Role) => void;
}) {
  return (
    <main className="screen picker">
      <h1>¿Quién eres en la banda?</h1>
      <p className="hint">Verás tu parte de cada canción. Puedes cambiarlo cuando quieras.</p>
      <div className="roles">
        {ROLES.map((r) => (
          <button
            key={r}
            className={r === current ? "role on" : "role"}
            onClick={() => onPick(r)}
          >
            <span aria-hidden>{ROLE_CONFIG[r].emoji}</span>
            {ROLE_CONFIG[r].label}
          </button>
        ))}
      </div>
    </main>
  );
}
