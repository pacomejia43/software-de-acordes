import { expect, it } from "vitest";
import { chordPreviewPosition } from "./chordPreviewPosition";

const size = { width: 188, height: 220 };
const viewport = { width: 1024, height: 768 };
it("places the diagram above a chord when there is room", () => {
  expect(
    chordPreviewPosition(
      { left: 300, top: 500, width: 28, height: 25 },
      size,
      viewport,
    ),
  ).toEqual({ left: 220, top: 272 });
});
it("flips below a chord near the top without covering it", () => {
  expect(
    chordPreviewPosition(
      { left: 300, top: 16, width: 28, height: 25 },
      size,
      viewport,
    ),
  ).toEqual({ left: 220, top: 49 });
});
it("keeps the card inside the left and right window edges", () => {
  expect(
    chordPreviewPosition(
      { left: 0, top: 500, width: 20, height: 25 },
      size,
      viewport,
    ).left,
  ).toBe(8);
  expect(
    chordPreviewPosition(
      { left: 1000, top: 500, width: 20, height: 25 },
      size,
      viewport,
    ).left,
  ).toBe(828);
});
it("clamps vertically when neither side has enough room", () => {
  expect(
    chordPreviewPosition({ left: 100, top: 100, width: 20, height: 25 }, size, {
      width: 400,
      height: 250,
    }).top,
  ).toBe(22);
});
