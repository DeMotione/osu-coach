/** Gear's drawing of a key from the side, laid down: a bar as long as the key goes deep, where it clicks and lets go,
 * and the part of it where rapid trigger works. */
import type { CSSProperties, ReactNode } from "react";

import type { Schemas } from "../api/client";
import { cx } from "../lib/cx";
import { depthMm, keyDepth, type KeyDepth as Depths } from "../lib/keyDepth";
import { ChartPanel } from "../shared";

const FLIP = 0.75; // from this deep on the words of a mark stand on its left, so they stay on the drawing

export function KeyDepth({ setup }: { setup: Schemas["SetupModel"] }) {
  const key = keyDepth(setup);
  if (!key)
    return (
      <ChartPanel className="key-depth key-depth--none">
        <p>{setup.keyboard === "rapid_trigger" ? "Fill in the actuation point to see your key here." : "An ordinary keyboard clicks at a fixed point: nothing to set."}</p>
      </ChartPanel>
    );
  const { stroke, clicks, letsGo, zone } = key;
  const at = (from: number, to?: number) =>
    ({ "--from": `${Math.min(1, from / stroke) * 100}%`, ...(to === undefined ? {} : { "--long": `${((to - from) / stroke) * 100}%` }) }) as CSSProperties;
  const mark = (name: string, depth: number, className?: string): ReactNode => (
    <div className={cx("key-depth__mark", className, depth / stroke > FLIP && "key-depth__mark--flip")} style={at(depth)}>
      <b>{name}</b>
      <span>{depthMm(depth)}</span>
    </div>
  );
  return (
    <ChartPanel className="key-depth">
      <h3 className="key-depth__title">How deep you press</h3>
      <div className="key-depth__key" role="img" aria-label={said(key)}>
        <div className="key-depth__bar">{zone && <div className="key-depth__zone" style={at(zone.from, zone.to)}>Rapid trigger</div>}</div>
        {clicks !== null && mark("Clicks", clicks)}
        {letsGo !== null && mark("Lets go", letsGo, "key-depth__mark--up")}
        {Array.from({ length: Math.floor(stroke) + 1 }, (_, mm) => (
          <span key={mm} className="key-depth__tick" style={at(mm)}>
            {mm}
          </span>
        ))}
      </div>
      <p className="key-depth__axis" aria-hidden="true">
        Depth (mm)
      </p>
    </ChartPanel>
  );
}

function said({ stroke, clicks, letsGo, zone }: Depths): string {
  return [
    `The key goes ${depthMm(stroke)} deep`,
    clicks !== null && `clicks at ${depthMm(clicks)}`,
    letsGo !== null && `lets go at ${depthMm(letsGo)}`,
    zone && `rapid trigger works from ${depthMm(zone.from)} to ${depthMm(zone.to)}`,
  ].filter(Boolean).join(", ");
}
