import { useState } from "react";
import { hexToHsv, hsvToHex, type Hsv } from "../lib/color";

/** Selector de color libre: cuadro de saturación/brillo, barra de matiz y hex. */
export function ColorPicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (hex: string) => void;
  disabled?: boolean;
}) {
  const [hsv, setHsv] = useState<Hsv>(
    hexToHsv(value) ?? { h: 200, s: 0.4, v: 0.9 },
  );
  const [text, setText] = useState(value);
  const apply = (next: Hsv, commit: boolean) => {
    setHsv(next);
    const hex = hsvToHex(next);
    setText(hex);
    if (commit) onChange(hex);
  };
  const drag =
    (move: (x: number, y: number, box: DOMRect) => Hsv) =>
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (disabled) return;
      const box = event.currentTarget.getBoundingClientRect();
      const target = event.currentTarget;
      target.setPointerCapture(event.pointerId);
      const at = (e: { clientX: number; clientY: number }, commit: boolean) =>
        apply(
          move(
            Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)),
            Math.max(0, Math.min(1, (e.clientY - box.top) / box.height)),
            box,
          ),
          commit,
        );
      at(event, false);
      const onMove = (e: PointerEvent) => at(e, false);
      const onUp = (e: PointerEvent) => {
        target.removeEventListener("pointermove", onMove);
        target.removeEventListener("pointerup", onUp);
        at(e, true);
      };
      target.addEventListener("pointermove", onMove);
      target.addEventListener("pointerup", onUp);
    };
  return (
    <div className="color-picker">
      <div
        className="cp-field"
        role="slider"
        aria-label="Saturación y brillo"
        aria-valuetext={hsvToHex(hsv)}
        style={{ ["--cp-hue" as string]: hsv.h }}
        onPointerDown={drag((x, y) => ({ h: hsv.h, s: x, v: 1 - y }))}
      >
        <i style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }} />
      </div>
      <div
        className="cp-hue"
        role="slider"
        aria-label="Matiz"
        aria-valuenow={Math.round(hsv.h)}
        onPointerDown={drag((_x, y) => ({ ...hsv, h: y * 360 }))}
      >
        <i style={{ top: `${(hsv.h / 360) * 100}%` }} />
      </div>
      <div className="cp-row">
        <span
          className="cp-current"
          style={{ background: hsvToHex(hsv) }}
          aria-hidden="true"
        />
        <label>
          #
          <input
            aria-label="Código de color"
            value={text.replace(/^#/, "")}
            maxLength={6}
            disabled={disabled}
            onChange={(e) => {
              const raw = "#" + e.target.value.replace(/[^0-9a-f]/gi, "");
              setText(raw);
              const parsed = hexToHsv(raw);
              if (parsed) {
                setHsv(parsed);
                onChange(hsvToHex(parsed));
              }
            }}
          />
        </label>
      </div>
    </div>
  );
}
