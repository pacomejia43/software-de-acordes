import { useCallback, useEffect, useState } from "react";
import type { Setlist } from "../shared/model";
import { AUTH_EVENT, api, hasSession } from "./api";
import { PinGate } from "./PinGate";
import { Library } from "./Library";
import { useRole } from "./prefs";
import { RolePicker } from "./RolePicker";
import { SongView } from "./SongView";

type Route =
  | { page: "home" }
  | { page: "song"; id: string; list: string | null }
  | { page: "setlist"; id: string };

function parse(hash: string): Route {
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "song" && parts[1])
    return { page: "song", id: parts[1], list: new URLSearchParams(query).get("list") };
  if (parts[0] === "setlist" && parts[1]) return { page: "setlist", id: parts[1] };
  return { page: "home" };
}

function useRoute() {
  const [route, setRoute] = useState(() => parse(location.hash));
  useEffect(() => {
    const on = () => setRoute(parse(location.hash));
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const go = useCallback((hash: string) => {
    location.hash = hash;
  }, []);
  return [route, go] as const;
}

export function App() {
  const [role, setRole] = useRole();
  const [route, go] = useRoute();
  const [picking, setPicking] = useState(false);
  const [lists, setLists] = useState<Setlist[]>([]);
  // "checking" until the server says whether a PIN is needed.
  const [locked, setLocked] = useState<"checking" | boolean>("checking");

  useEffect(() => {
    let cancelled = false;
    api.session().then(
      (s) => !cancelled && setLocked(s.pin_required && !hasSession()),
      // Offline: trust a previous sign-in so the band can still read songs.
      () => !cancelled && setLocked(false),
    );
    const on = () => setLocked(true);
    addEventListener(AUTH_EVENT, on);
    return () => {
      cancelled = true;
      removeEventListener(AUTH_EVENT, on);
    };
  }, []);

  useEffect(() => {
    if (locked === false) api.setlists().then(setLists, () => undefined);
  }, [route.page, locked]);

  if (locked === "checking") return <main className="screen" aria-busy="true" />;
  if (locked) return <PinGate onDone={() => setLocked(false)} />;

  if (!role || picking)
    return (
      <RolePicker
        current={role}
        onPick={(r) => {
          setRole(r);
          setPicking(false);
        }}
      />
    );

  if (route.page === "song") {
    const list = lists.find((l) => l.id === route.list);
    const index = list ? list.song_ids.indexOf(route.id) : -1;
    const neighbors = {
      prev: list && index > 0 ? list.song_ids[index - 1] : null,
      next: list && index >= 0 ? (list.song_ids[index + 1] ?? null) : null,
      label: list && index >= 0 ? `${index + 1}/${list.song_ids.length}` : null,
    };
    const open = (id: string) =>
      go(`/song/${id}${list ? `?list=${list.id}` : ""}`);
    return (
      <SongView
        id={route.id}
        role={role}
        neighbors={neighbors}
        onBack={() => go("/")}
        onGo={open}
      />
    );
  }
  if (route.page === "setlist") {
    const list = lists.find((l) => l.id === route.id);
    if (list?.song_ids.length) {
      go(`/song/${list.song_ids[0]}?list=${list.id}`);
      return null;
    }
    if (list) {
      go("/");
      return null;
    }
    return <main className="screen"><p className="empty">Cargando setlist…</p></main>;
  }
  return (
    <Library
      role={role}
      onChangeRole={() => setPicking(true)}
      onOpenSong={(id) => go(`/song/${id}`)}
      onOpenSetlist={(id) => go(`/setlist/${id}`)}
    />
  );
}
