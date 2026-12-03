import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ListMusic, Music, Plus, Trash2, UserRound } from "lucide-react";
import type { Role, Setlist, SongSummary } from "../shared/model";
import { api, newId } from "./api";
import { ROLE_CONFIG } from "./roles";

export function Library({
  role,
  onChangeRole,
  onOpenSong,
  onOpenSetlist,
}: {
  role: Role;
  onChangeRole: () => void;
  onOpenSong: (id: string) => void;
  onOpenSetlist: (id: string) => void;
}) {
  const [songs, setSongs] = useState<SongSummary[] | null>(null);
  const [lists, setLists] = useState<Setlist[]>([]);
  const [tab, setTab] = useState<"songs" | "lists">("lists");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Setlist | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, l] = await Promise.all([api.songs(), api.setlists()]);
      setSongs(s);
      setLists(l);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(
    () =>
      (songs ?? []).filter((s) =>
        s.title.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [songs, query],
  );
  const titles = useMemo(() => new Map((songs ?? []).map((s) => [s.id, s.title])), [songs]);
  const config = ROLE_CONFIG[role];

  return (
    <main className="screen library">
      <header className="bar-top">
        <h1>Mis Acordes</h1>
        <button onClick={onChangeRole}>
          <UserRound size={18} /> {config.emoji} {config.label}
        </button>
      </header>
      <nav className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "lists"} className={tab === "lists" ? "on" : ""} onClick={() => setTab("lists")}>
          <ListMusic size={16} /> Setlists
        </button>
        <button role="tab" aria-selected={tab === "songs"} className={tab === "songs" ? "on" : ""} onClick={() => setTab("songs")}>
          <Music size={16} /> Canciones
        </button>
      </nav>
      {error && (
        <div className="banner" role="alert">
          {error} <button onClick={() => void load()}>Reintentar</button>
        </div>
      )}
      {songs === null && !error && <p className="empty">Cargando…</p>}
      {tab === "songs" && songs && (
        <section>
          <input
            className="search"
            type="search"
            placeholder="Buscar canción"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ul className="list">
            {shown.map((s) => (
              <li key={s.id}>
                <button onClick={() => onOpenSong(s.id)}>{s.title}</button>
              </li>
            ))}
          </ul>
          {!songs.length && (
            <p className="empty">
              Aún no hay canciones. Publícalas desde la app de escritorio.
            </p>
          )}
        </section>
      )}
      {tab === "lists" && songs && (
        <section>
          <ul className="list">
            {lists.map((l) => (
              <li key={l.id} className="split">
                <button onClick={() => onOpenSetlist(l.id)}>
                  {l.name} <small>{l.song_ids.length} canciones</small>
                </button>
                <button className="ghost" onClick={() => setEditing(l)}>
                  Editar
                </button>
              </li>
            ))}
          </ul>
          {!lists.length && <p className="empty">Crea tu primer setlist para la presentación.</p>}
          <button
            className="primary wide"
            onClick={() => setEditing({ id: newId(), name: "", song_ids: [], updated_at: 0 })}
          >
            <Plus size={18} /> Nuevo setlist
          </button>
        </section>
      )}
      {editing && (
        <SetlistEditor
          list={editing}
          titles={titles}
          songs={songs ?? []}
          isNew={!lists.some((l) => l.id === editing.id)}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </main>
  );
}

function SetlistEditor({
  list,
  songs,
  titles,
  isNew,
  onClose,
  onDone,
}: {
  list: Setlist;
  songs: SongSummary[];
  titles: Map<string, string>;
  isNew: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(list.name);
  const [ids, setIds] = useState(list.song_ids);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const move = (i: number, d: number) => {
    const next = [...ids];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setIds(next);
  };
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const available = songs.filter((s) => !ids.includes(s.id));
  return (
    <div className="backdrop" onClick={onClose}>
      <form
        className="dialog tall"
        role="dialog"
        aria-label="Setlist"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => api.saveSetlist({ id: list.id, name: name.trim(), song_ids: ids }));
        }}
      >
        <h2>{isNew ? "Nuevo setlist" : "Editar setlist"}</h2>
        <input
          value={name}
          maxLength={80}
          placeholder="Nombre (ej. Sábado en vivo)"
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
        <h3>Orden</h3>
        <ol className="order">
          {ids.map((id, i) => (
            <li key={id}>
              <span>{titles.get(id) ?? "(canción no disponible)"}</span>
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Subir">
                <ArrowUp size={16} />
              </button>
              <button type="button" disabled={i === ids.length - 1} onClick={() => move(i, 1)} aria-label="Bajar">
                <ArrowDown size={16} />
              </button>
              <button type="button" onClick={() => setIds(ids.filter((x) => x !== id))} aria-label="Quitar">
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ol>
        {!!available.length && (
          <>
            <h3>Agregar</h3>
            <ul className="list compact">
              {available.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => setIds([...ids, s.id])}>
                    <Plus size={14} /> {s.title}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {error && <p className="error">{error}</p>}
        <div className="actions">
          {!isNew && (
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() => {
                if (confirm(`¿Borrar el setlist «${list.name}»?`))
                  void run(() => api.deleteSetlist(list.id));
              }}
            >
              Borrar
            </button>
          )}
          <button type="button" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="primary" disabled={busy || !name.trim()}>
            Guardar
          </button>
        </div>
      </form>
    </div>
  );
}
