import { expect, it } from "vitest";
import cases from "../../fixtures/practice-transpose.json";
import { transposeLabel } from "./transpose";

it.each(cases as [string, number, boolean, string][])(
  "transporta %s por %i (bemoles %s) a %s",
  (label, semitones, flats, expected) => {
    expect(transposeLabel(label, semitones, flats)).toBe(expected);
  },
);
