import { useId, type CSSProperties } from "react";

import type { TargetOption } from "../lib/starCompare";
import { starColor, starTextColor } from "../lib/starColors";
import { IconLock, IconStar } from "../shared";

/** Star ratings to pick from, each in osu!'s colour for it; locked ones are grey with a lock. */
export function StarPicker({
  options,
  value,
  onChange,
  label,
}: {
  options: TargetOption[];
  value: number;
  onChange: (v: number) => void;
  label: string;
}) {
  const name = useId();
  return (
    <div className="star-picker" role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const style = { "--star": starColor(o.value), "--star-text": starTextColor(o.value) } as CSSProperties;
        const cls = [
          "star-picker__option",
          o.value === value && "checked",
          o.disabled && "locked",
        ]
          .filter(Boolean)
          .join(" ");
        const spoken = o.title ? `${o.label}, ${o.title}` : o.disabled ? `${o.label}, locked` : o.label;
        return (
          <label key={o.value} className={cls} style={style} title={o.title}>
            <input
              type="radio"
              name={name}
              checked={o.value === value}
              disabled={o.disabled}
              aria-label={spoken}
              onChange={() => onChange(o.value)}
            />
            {o.disabled && <IconLock />}
            {Number(o.value.toFixed(1))}
            <IconStar />
            {o.comfort && <span className="star-picker__yours">your comfort</span>}
          </label>
        );
      })}
    </div>
  );
}
