import { useCallback, useEffect, useRef, useState } from "react";

/** Plays the device's own audio when there is one; otherwise a silent clock. */
export function usePlayer(durationMs: number, source: string | null) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const timeRef = useRef(0);
  const clock = useRef({ start: 0, base: 0 });

  useEffect(() => {
    if (!source) return;
    const element = new Audio(source);
    element.preload = "auto";
    element.onended = () => setPlaying(false);
    audio.current = element;
    return () => {
      element.pause();
      element.removeAttribute("src");
      audio.current = null;
    };
  }, [source]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    clock.current = { start: performance.now(), base: timeRef.current };
    const tick = () => {
      const element = audio.current;
      const now = element
        ? element.currentTime * 1000
        : clock.current.base + (performance.now() - clock.current.start);
      if (now >= durationMs) {
        timeRef.current = durationMs;
        setTime(durationMs);
        setPlaying(false);
        return;
      }
      timeRef.current = now;
      setTime(now);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, durationMs]);

  useEffect(() => {
    if (!playing) audio.current?.pause();
    else void audio.current?.play().catch(() => setPlaying(false));
  }, [playing, source]);

  const seek = useCallback(
    (ms: number) => {
      const next = Math.max(0, Math.min(durationMs, ms));
      timeRef.current = next;
      clock.current = { start: performance.now(), base: next };
      if (audio.current) audio.current.currentTime = next / 1000;
      setTime(next);
    },
    [durationMs],
  );
  const toggle = useCallback(() => {
    if (timeRef.current >= durationMs) seek(0);
    setPlaying((p) => !p);
  }, [durationMs, seek]);

  return { time, playing, seek, toggle, hasAudio: !!source };
}
