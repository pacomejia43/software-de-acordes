import { useCallback, useState } from "react";
import type { Role } from "../shared/model";
import { isRole } from "./roles";

export function usePref<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (next: T) => {
      setValue(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* storage full or blocked: keep the in-memory value */
      }
    },
    [key],
  );
  return [value, set] as const;
}

export function useRole() {
  const [raw, set] = usePref<string | null>("visor.role", null);
  return [isRole(raw) ? (raw as Role) : null, set as (r: Role | null) => void] as const;
}
