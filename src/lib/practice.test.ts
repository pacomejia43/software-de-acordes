import { expect, it } from "vitest";
import { auditionRange, defaultPractice, practiceKey } from "./practice";
it("compares saved section settings independently of object property order", () => {
  const local = {
    ...defaultPractice(),
    markers: [{ id: "intro", title: "Intro", start_ms: 1200 }],
  };
  const saved = {
    ...defaultPractice(),
    markers: [{ start_ms: 1200, id: "intro", title: "Intro" }],
  };
  expect(practiceKey(local)).toBe(practiceKey(saved));
  expect(practiceKey(local)).not.toBe(practiceKey({ ...local, capo: 2 }));
  expect(practiceKey(local)).not.toBe(
    practiceKey({
      ...local,
      markers: [{ id: "intro", title: "Verso", start_ms: 1200 }],
    }),
  );
});
it("keeps at least half a second when reviewing the very last short chord", () => {
  expect(auditionRange({ start_ms: 9950, end_ms: 10000 }, 10000)).toEqual({
    start_ms: 9500,
    end_ms: 10000,
  });
});
it("pads a review region and abstains if the entire song is too short", () => {
  expect(auditionRange({ start_ms: 1000, end_ms: 2000 }, 4000)).toEqual({
    start_ms: 600,
    end_ms: 2400,
  });
  expect(auditionRange({ start_ms: 0, end_ms: 200 }, 200)).toBeNull();
});
