import { describe, expect, it } from "vitest";
import { hexToHsv, hsvToHex, tintVars } from "./color";

describe("color", () => {
  it("convierte hex y HSV sin perder el color", () => {
    for (const hex of ["#ff0000", "#33aa77", "#123456", "#ffffff", "#000000"]) {
      expect(hsvToHex(hexToHsv(hex)!)).toBe(hex);
    }
    expect(hexToHsv("rojo")).toBeNull();
  });
  it("los grises no tienen intensidad", () => {
    expect(tintVars("#808080")?.sat).toBe(0);
    expect(tintVars("#ff0000")?.hue).toBe(0);
    expect(tintVars("#00ff00")?.hue).toBe(120);
  });
});
