import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { StemName, StemTrack } from "../lib/types";

export function useStemMixer(
  masterRef: RefObject<HTMLAudioElement | null>,
  tracks: StemTrack[],
  enabled: boolean,
  gains: Record<StemName, number>,
  onError: (message: string) => void,
) {
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const levels = useRef(gains);
  levels.current = gains;
  const channels = useRef<{ name: StemName; audio: HTMLAudioElement }[]>([]);
  useEffect(() => {
    for (const c of channels.current)
      c.audio.volume = Math.max(
        0,
        Math.min(1, gains[c.name] * (masterRef.current?.volume ?? 1)),
      );
  }, [gains]);
  useEffect(() => {
    const master = masterRef.current;
    if (!master || !enabled || tracks.length !== 4) {
      setReady(false);
      setLoading(false);
      return;
    }
    let disposed = false,
      failed = false,
      token = 0;
    const muted = master.muted;
    const list = tracks.map((track) => {
      const audio = new Audio();
      audio.preload = "auto";
      audio.volume = 0;
      audio.preservesPitch = true;
      audio.src = track.src;
      return { name: track.name, audio };
    });
    channels.current = list;
    setLoading(true);
    setReady(false);
    const stop = () => {
      token++;
      for (const c of list) c.audio.pause();
    };
    const volume = () => {
      for (const c of list)
        c.audio.volume = Math.max(
          0,
          Math.min(1, levels.current[c.name] * master.volume),
        );
    };
    const fail = () => {
      if (disposed || failed) return;
      failed = true;
      stop();
      master.muted = muted;
      setLoading(false);
      setReady(false);
      onError(
        "No se pudieron reproducir las pistas. Se conserva el audio original.",
      );
    };
    const sync = () => {
      for (const c of list) {
        c.audio.playbackRate = master.playbackRate;
        if (
          c.audio.readyState >= 1 &&
          Math.abs(c.audio.currentTime - master.currentTime) > 0.06
        )
          c.audio.currentTime = Math.min(
            master.currentTime,
            c.audio.duration || master.currentTime,
          );
      }
    };
    const play = async () => {
      if (
        disposed ||
        failed ||
        master.paused ||
        master.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
        master.seeking ||
        !list.every((c) => c.audio.readyState >= 2)
      )
        return;
      const mine = ++token;
      sync();
      try {
        await Promise.all(list.map((c) => c.audio.play()));
        if (disposed || failed || mine !== token || master.paused) {
          if (master.paused) stop();
          return;
        }
        volume();
        master.muted = true;
        setReady(true);
        setLoading(false);
      } catch {
        if (mine === token && !disposed && !master.paused) fail();
      }
    };
    const loaded = () => {
      if (list.every((c) => c.audio.readyState >= 2)) {
        setLoading(false);
        sync();
        if (!master.paused) void play();
      }
    };
    const stalled = () => {
      if (
        disposed ||
        failed ||
        master.paused ||
        master.seeking ||
        !master.muted
      )
        return;
      if (
        list.some(
          (c) => c.audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA,
        ) &&
        !list.some((c) => c.audio.seeking)
      )
        fail();
    };
    const seek = () => {
      stop();
      sync();
      if (!master.paused) void play();
    };
    const tick = () => {
      sync();
    };
    for (const c of list) {
      c.audio.addEventListener("canplay", loaded);
      c.audio.addEventListener("error", fail);
      c.audio.addEventListener("waiting", stalled);
      c.audio.addEventListener("stalled", stalled);
      c.audio.load();
    }
    master.addEventListener("play", play);
    master.addEventListener("playing", play);
    master.addEventListener("waiting", stop);
    master.addEventListener("pause", stop);
    master.addEventListener("seeking", stop);
    master.addEventListener("seeked", seek);
    master.addEventListener("ratechange", tick);
    master.addEventListener("timeupdate", tick);
    master.addEventListener("emptied", stop);
    master.addEventListener("error", stop);
    master.addEventListener("volumechange", volume);
    const timeout = setTimeout(() => {
      if (!list.every((c) => c.audio.readyState >= 2)) fail();
    }, 15000);
    let starvedAt = 0;
    const watchdog = setInterval(() => {
      if (
        disposed ||
        failed ||
        master.paused ||
        master.seeking ||
        !master.muted ||
        master.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
        list.every(
          (c) => c.audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA,
        )
      ) {
        starvedAt = 0;
        return;
      }
      if (!starvedAt) starvedAt = performance.now();
      else if (performance.now() - starvedAt > 1000) fail();
    }, 250);
    loaded();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      clearInterval(watchdog);
      stop();
      master.muted = muted;
      channels.current = [];
      for (const c of list) {
        c.audio.removeEventListener("canplay", loaded);
        c.audio.removeEventListener("error", fail);
        c.audio.removeEventListener("waiting", stalled);
        c.audio.removeEventListener("stalled", stalled);
        c.audio.removeAttribute("src");
        c.audio.load();
      }
      master.removeEventListener("play", play);
      master.removeEventListener("playing", play);
      master.removeEventListener("waiting", stop);
      master.removeEventListener("pause", stop);
      master.removeEventListener("seeking", stop);
      master.removeEventListener("seeked", seek);
      master.removeEventListener("ratechange", tick);
      master.removeEventListener("timeupdate", tick);
      master.removeEventListener("emptied", stop);
      master.removeEventListener("error", stop);
      master.removeEventListener("volumechange", volume);
    };
  }, [masterRef, tracks, enabled, onError]);
  return { loading, ready };
}
