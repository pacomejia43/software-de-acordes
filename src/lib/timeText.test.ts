import { describe, expect, it } from "vitest";
import { formatTime, parseTime } from "./timeText";

describe("tiempo escrito como en el reproductor", () => {
  it("muestra minutos:segundos con décimas", () => {
    expect(formatTime(104900)).toBe("1:44.9");
    expect(formatTime(0)).toBe("0:00.0");
    expect(formatTime(59960)).toBe("0:59.9");
  });
  it("lee m:ss, décimas y segundos sueltos", () => {
    expect(parseTime("1:44")).toBe(104000);
    expect(parseTime("1:44.9")).toBe(104900);
    expect(parseTime("1:44,9")).toBe(104900);
    expect(parseTime("104.9")).toBe(104900);
    expect(parseTime(" 0:05 ")).toBe(5000);
  });
  it("rechaza lo que no es un tiempo", () => {
    expect(parseTime("")).toBeNull();
    expect(parseTime("1:75")).toBeNull();
    expect(parseTime("abc")).toBeNull();
    expect(parseTime("-3")).toBeNull();
  });
  it("lo escrito y lo mostrado coinciden", () => {
    for (const ms of [0, 100, 59900, 104900, 3599900])
      expect(parseTime(formatTime(ms))).toBe(ms);
  });
});
