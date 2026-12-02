import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/ipc";
import { defaultPractice, practiceKey } from "../lib/practice";
import type { PracticeSettings, SongDocument } from "../lib/types";

export function usePracticeSettings(
  song: SongDocument,
  onSaved: (song: SongDocument) => void,
) {
  const initial = song.practice ?? defaultPractice();
  const [settings, setSettings] = useState(initial);
  const current = useRef(settings);
  const baseline = useRef(practiceKey(initial));
  const [savedJSON, setSavedJSON] = useState(baseline.current);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef<Promise<SongDocument> | null>(null);
  useEffect(() => {
    const incoming = song.practice ?? defaultPractice();
    const json = practiceKey(incoming);
    if (practiceKey(current.current) === baseline.current) {
      current.current = incoming;
      setSettings(incoming);
    }
    baseline.current = json;
    setSavedJSON(json);
  }, [song.id, song.practice, song.practice_revision]);
  const change = useCallback((next: PracticeSettings) => {
    current.current = next;
    setSettings(next);
  }, []);
  const save = async (): Promise<SongDocument> => {
    if (inFlight.current) {
      await inFlight.current;
      if (practiceKey(current.current) === baseline.current) return song;
    }
    const snapshot = current.current;
    const snapshotKey = practiceKey(snapshot);
    setSaving(true);
    const request = api
      .practice(song.id, song.revision, snapshot)
      .then((saved) => {
        const accepted = saved.practice ?? snapshot;
        const json = practiceKey(accepted);
        if (practiceKey(current.current) === snapshotKey) {
          current.current = accepted;
          setSettings(accepted);
        }
        baseline.current = json;
        setSavedJSON(json);
        onSaved(saved);
        return saved;
      });
    inFlight.current = request;
    try {
      return await request;
    } finally {
      if (inFlight.current === request) {
        inFlight.current = null;
        setSaving(false);
      }
    }
  };
  return {
    settings,
    change,
    save,
    saving,
    pending: practiceKey(settings) !== savedJSON,
  };
}
