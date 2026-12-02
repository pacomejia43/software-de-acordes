import { expect, it } from "vitest";
import { mergeSong } from "./songMerge";
import { defaultPractice } from "./practice";
import type { SongDocument } from "./types";
const song = (revision: number, practice_revision: number, bpm: number) =>
  ({
    id: "a",
    revision,
    practice_revision,
    title: `revision ${revision}`,
    practice: { ...defaultPractice(), bpm },
  }) as SongDocument;
it("keeps newer practice when an older bootstrap contains a new content revision", () => {
  const merged = mergeSong(song(1, 3, 130), song(2, 2, 120));
  expect(merged.revision).toBe(2);
  expect(merged.practice?.bpm).toBe(130);
  expect(merged.practice_revision).toBe(3);
});
it("keeps newer content when an older save response brings newer practice", () => {
  const merged = mergeSong(song(4, 2, 120), song(3, 3, 130));
  expect(merged.revision).toBe(4);
  expect(merged.title).toBe("revision 4");
  expect(merged.practice?.bpm).toBe(130);
});
it("does not restore invalid old loop bounds when practice versions tie after duration changes", () => {
  const old = {
    ...song(1, 2, 120),
    duration_ms: 5000,
    practice: { ...defaultPractice(), loop_end_ms: 5000 },
  };
  const shortened = {
    ...song(2, 2, 120),
    duration_ms: 3000,
    practice: { ...defaultPractice(), loop_end_ms: 3000 },
  };
  expect(mergeSong(shortened, old).practice?.loop_end_ms).toBe(3000);
});
