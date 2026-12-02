import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  beatAt,
  loopTarget,
  metronomeWindow,
  practiceLoop,
} from "../lib/practiceTiming";
import type { PracticeSettings } from "../lib/types";

const LOOKAHEAD_S = 0.12;
const FIRST_CLICK_GRACE_S = 0.018;
const SCHEDULE_INTERVAL_MS = 25;

export function usePracticeTransport(
  audioRef: RefObject<HTMLAudioElement | null>,
  settings: PracticeSettings,
  duration: number,
) {
  const audioContext = useRef<AudioContext | null>(null);
  const [beat, setBeat] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const resumeMetronome = useCallback(() => {
    try {
      const context = audioContext.current ?? new AudioContext();
      audioContext.current = context;
      if (context.state === "running") return;
      void context
        .resume()
        .then(() => {
          if (audioContext.current === context) setError(null);
        })
        .catch(() => {
          if (audioContext.current === context)
            setError("No se pudo iniciar el metrónomo.");
        });
    } catch {
      setError("No se pudo iniciar el metrónomo.");
    }
  }, []);

  useEffect(
    () => () => {
      const context = audioContext.current;
      audioContext.current = null;
      if (context && context.state !== "closed")
        void context.close().catch(() => {});
    },
    [],
  );

  const {
    bpm,
    beats_per_bar,
    beat_offset_ms,
    metronome_enabled,
    loop_enabled,
    loop_start_ms,
    loop_end_ms,
  } = settings;

  useEffect(() => {
    const audio = audioRef.current;
    const loop = practiceLoop(
      { loop_enabled, loop_start_ms, loop_end_ms },
      duration,
    );
    const metronome = metronome_enabled && bpm !== null;
    if (!audio || (!loop && !metronome)) {
      setBeat(0);
      return;
    }

    const rhythm = { bpm, beats_per_bar, beat_offset_ms };
    const voices = new Map<OscillatorNode, GainNode>();
    let lastScheduled = -1;
    let frame = 0;
    let interval = 0;
    let liveBeat = 0;
    let grace = FIRST_CLICK_GRACE_S;
    let waiting = false;
    let playIntent = !audio.paused;

    const showBeat = (next: number) => {
      if (liveBeat === next) return;
      liveBeat = next;
      setBeat(next);
    };

    const clearVoices = () => {
      for (const [oscillator, gain] of voices) {
        oscillator.onended = null;
        oscillator.disconnect();
        gain.disconnect();
        oscillator.stop();
      }
      voices.clear();
      lastScheduled = -1;
    };

    const stop = () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(interval);
      frame = 0;
      interval = 0;
      clearVoices();
      showBeat(0);
    };

    const isPlaying = () =>
      !waiting &&
      !audio.paused &&
      !audio.ended &&
      !audio.seeking &&
      audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;

    const updateClock = () => {
      if (!isPlaying()) return false;
      const mediaMs = audio.currentTime * 1000;
      const repeatAt = loopTarget(loop, Math.round(mediaMs));
      if (repeatAt !== null) {
        stop();
        audio.currentTime = repeatAt / 1000;
        return false;
      }
      if (metronome) showBeat(beatAt(rhythm, mediaMs));
      return true;
    };

    const tick = () => {
      frame = 0;
      if (updateClock()) frame = window.requestAnimationFrame(tick);
    };

    const schedule = () => {
      if (!updateClock()) return;
      const context = audioContext.current;
      if (!context || context.state !== "running") return;
      const rate = audio.playbackRate;
      const mediaMs = audio.currentTime * 1000;
      const early = lastScheduled < 0 ? grace : 0;
      const start = Math.max(
        loop?.start_ms ?? 0,
        mediaMs - early * rate * 1000,
      );
      const delay = (mediaMs - start) / (rate * 1000);
      const end = Math.min(loop?.end_ms ?? duration, audio.duration * 1000);

      for (const pulse of metronomeWindow(
        rhythm,
        start,
        rate,
        LOOKAHEAD_S + delay,
        end,
      )) {
        if (pulse.index <= lastScheduled) continue;
        const when = context.currentTime + Math.max(0, pulse.delay_s - delay);
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = pulse.accent ? 1320 : 880;
        gain.gain.setValueAtTime(0.0001, when);
        gain.gain.exponentialRampToValueAtTime(
          pulse.accent ? 0.15 : 0.1,
          when + 0.004,
        );
        gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.034);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.onended = () => {
          oscillator.disconnect();
          gain.disconnect();
          voices.delete(oscillator);
        };
        voices.set(oscillator, gain);
        oscillator.start(when);
        oscillator.stop(when + 0.035);
        lastScheduled = pulse.index;
      }
    };

    const restart = (firstClickGrace = FIRST_CLICK_GRACE_S) => {
      stop();
      grace = firstClickGrace;
      if (!updateClock()) return;
      frame = window.requestAnimationFrame(tick);
      if (metronome) {
        interval = window.setInterval(schedule, SCHEDULE_INTERVAL_MS);
        schedule();
      }
    };

    const onPlay = () => {
      playIntent = true;
    };
    const onPlaying = () => {
      waiting = false;
      if (!frame) restart();
    };
    const onPause = () => {
      if (!audio.ended) playIntent = false;
      stop();
    };
    const onWaiting = () => {
      waiting = true;
      stop();
    };
    const onSeeked = () => {
      waiting = audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA;
      restart();
    };
    const onRateChange = () => restart(0);
    const onEnded = () => {
      stop();
      const wasPlaying = playIntent;
      playIntent = false;
      if (!loop || !wasPlaying || loop.start_ms >= audio.duration * 1000)
        return;
      audio.currentTime = loop.start_ms / 1000;
      void audio.play().catch(() => {});
    };
    const onEmptied = () => {
      playIntent = false;
      waiting = false;
      stop();
    };

    audio.addEventListener("play", onPlay);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("seeking", stop);
    audio.addEventListener("seeked", onSeeked);
    // Media events keep the loop active when the WebView suspends animation frames.
    if (loop) audio.addEventListener("timeupdate", updateClock);
    audio.addEventListener("ratechange", onRateChange);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("emptied", onEmptied);
    audio.addEventListener("error", onEmptied);
    restart();
    return () => {
      stop();
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("waiting", onWaiting);
      audio.removeEventListener("seeking", stop);
      audio.removeEventListener("seeked", onSeeked);
      if (loop) audio.removeEventListener("timeupdate", updateClock);
      audio.removeEventListener("ratechange", onRateChange);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("emptied", onEmptied);
      audio.removeEventListener("error", onEmptied);
    };
  }, [
    audioRef,
    bpm,
    beat_offset_ms,
    beats_per_bar,
    metronome_enabled,
    loop_enabled,
    loop_start_ms,
    loop_end_ms,
    duration,
  ]);

  return { beat, resumeMetronome, error: metronome_enabled ? error : null };
}
