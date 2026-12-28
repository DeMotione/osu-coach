import type { CSSProperties } from "react";

/** A slider with one handle for a ``value`` of ``min``–``max``, without a label of its own (``label`` names it to
 * screen readers): a volume, a size. */
export function Slider({ min, max, step, value, onChange, label, format, className }: {
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  label: string;
  format: (v: number) => string;
  className?: string;
}) {
  const at = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <input
      type="range"
      className={className ? `slider ${className}` : "slider"}
      style={{ "--at": `${at}%` } as CSSProperties}
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      aria-valuetext={format(value)}
      title={`${label}: ${format(value)}`}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}
