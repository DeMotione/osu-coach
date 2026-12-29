import type { Schemas } from "../api/client";
import { mapWeight } from "../lib/levelWeight";

const W = 1000;
const BASE = 176; // the hill's foot, and its top
const TOP = 44;
const UNDER = 2.38; // stars shown under and over the level
const OVER = 3.32;

const share = (w: number) => (w >= 0.005 ? `${Math.round(w * 100)}%` : "~0%");

/** How much a map counts by its star rating: a hill, flat over the maps that count fully. */
export function LevelHill({ level, info }: { level: number; info: Schemas["LevelInfo"] }) {
  const { band, sigma } = info;
  const x = (off: number) => 40 + ((off + UNDER) / (UNDER + OVER)) * (W - 80);
  const y = (w: number) => BASE - w * (BASE - TOP);
  const line = Array.from({ length: 115 }, (_, i) => {
    const off = -UNDER + (i / 114) * (UNDER + OVER);
    return `${i ? "L" : "M"}${x(off).toFixed(1)} ${y(mapWeight(off, band, sigma)).toFixed(1)}`;
  }).join("");
  // the API's steps off the level, on both sides; those that count fully are the flat top
  const steps = info.weights.filter((w) => w.stars_off > band);
  const marks = [...steps.map((w) => ({ off: -w.stars_off, w: w.weight })).reverse(), ...steps.map((w) => ({ off: w.stars_off, w: w.weight }))].filter(
    (m) => m.off > -UNDER && m.off < OVER && level + m.off >= 0,
  );
  const full = `${(level - band).toFixed(1)} to ${(level + band).toFixed(1)}`;
  const spoken = steps.map((w) => `${share(w.weight)} at ${w.stars_off} stars off your level`).join(", ");
  return (
    <svg className="level-hill" viewBox={`0 0 ${W} 238`} role="img" aria-label={`How much each map counts: fully from ${full} SR, ${spoken}`}>
      <path className="level-hill__area" d={`${line}L${W - 40} ${BASE}L40 ${BASE}Z`} />
      <path className="level-hill__line" d={line} />
      <path className="level-hill__foot" d={`M40 ${BASE}H${W - 40}`} />
      {marks.map((m) => {
        const steep = m.w > 0.05; // on the slope its share stands beside the dot, at the foot above it
        const side = m.off < 0 ? -1 : 1;
        return (
          <g key={m.off}>
            <circle className="level-hill__dot" cx={x(m.off)} cy={y(m.w)} r={6} />
            <text className="level-hill__share" x={x(m.off) + (steep ? side * 9 : 0)} y={y(m.w) - (steep ? 12 : 16)} textAnchor={!steep ? "middle" : side < 0 ? "end" : "start"}>
              {share(m.w)}
            </text>
            <text className="level-hill__sr" x={x(m.off)} y={202} textAnchor="middle">{(level + m.off).toFixed(1)}</text>
          </g>
        );
      })}
      <text className="level-hill__share" x={x(0)} y={32} textAnchor="middle">100%</text>
      <text className="level-hill__sr" x={x(0)} y={202} textAnchor="middle">{full}</text>
      <text className="level-hill__sr" x={x(0)} y={229} textAnchor="middle">Map SR</text>
    </svg>
  );
}
