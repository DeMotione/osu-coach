/** The map of the Aim page (#199): the tablet, its area and the playfield in it, the playfield a grid of small
 * hexagons, grey, and pink where the player misses clearly more than usual (the pinker, the more). Without the area it
 * is drawn on the screen. Up close the playfield fills the drawing (#214). The hexagons only draw it: each miss was measured at its own position. */
import { useMemo } from "react";

import type { Schemas } from "../api/client";
import { chartTheme, hexTone } from "../charts/palette";
import { CLOSE_HEX_PX, hexCells, hexGrid, hexPath, hexSize, MIN_HEX_PX } from "../lib/hex";
import type { TabletView } from "../lib/tablet";
import { useTheme } from "../lib/theme";
import { TabletDrawing } from "./TabletDrawing";
import type { DrawingLayout } from "./tabletLayout";

const GAP = 0.86; // a hexagon drawn this much of its cell, so the grid shows
const LEGEND = [0, 0.25, 0.5, 0.75, 1]; // the heats of the legend's hexagons

/** "1 miss here, 2.4× your usual rate" */
const said = (misses: number, ratio: number) => `${misses} ${misses === 1 ? "miss" : "misses"} here, ${ratio.toFixed(1)}× your usual rate`;

const useChartTheme = () => {
  const { dark } = useTheme();
  return useMemo(() => chartTheme(dark), [dark]);
};

/** ``what``: what the heat counts ("notes", "slider ends"); ``close``: the playfield alone, as large as fits. */
export function TabletHeat({ view, data, what, close = false }: { view: TabletView; data?: Schemas["AimHeat"]; what: string; close?: boolean }) {
  return (
    <TabletDrawing view={view} close={close} label={`The ${what} you miss, on ${view.area ? "your tablet area" : "your screen"}`} legend={<HeatLegend area={!!view.area && !close} />}>
      {(l) => <Cells layout={l} data={data} least={close ? CLOSE_HEX_PX : MIN_HEX_PX} />}
    </TabletDrawing>
  );
}

/** ``least``: a hexagon's radius on the screen at least (px). */
function Cells({ layout: { playfield: pf, scale }, data, least }: { layout: DrawingLayout; data?: Schemas["AimHeat"]; least: number }) {
  const theme = useChartTheme();
  const hex = hexSize(Math.min(pf.width / 512, pf.height / 384) * scale, least); // small cells, but big enough to see
  const grid = useMemo(() => hexGrid(512, 384, hex).map((h) => hexPath(h.x, h.y, hex * GAP)).join(""), [hex]);
  const cells = useMemo(() => (data ? hexCells(data.x, data.y, data.heat, data.ratio, hex) : []), [data, hex]);
  // the playfield's osu!px on the drawing (an area of another shape than the screen stretches it, as on the tablet)
  return (
    <g transform={`translate(${pf.x} ${pf.y}) scale(${pf.width / 512} ${pf.height / 384})`}>
      <path d={grid} fill={hexTone(0, theme)} />
      {cells.map((c) => (
        <path key={`${c.q},${c.r}`} className="tablet-heat__hot" d={hexPath(c.x, c.y, hex * GAP)} fill={hexTone(c.heat, theme)}>
          <title>{said(c.misses, c.ratio)}</title>
        </path>
      ))}
    </g>
  );
}

/** The colour scale, then what the outlines are. */
function HeatLegend({ area }: { area: boolean }) {
  const theme = useChartTheme();
  return (
    <div className="tablet-heat__legend" aria-hidden="true">
      <span>As usual</span>
      <svg width={LEGEND.length * 20 - 6} height="15">
        {LEGEND.map((h, i) => (
          <path key={h} d={hexPath(7 + i * 20, 7.5, 7)} fill={hexTone(h, theme)} />
        ))}
      </svg>
      <span>2.5x as often or more</span>
      {area && <span className="tablet-heat__key tablet-heat__key--area">Area</span>}
      <span className="tablet-heat__key tablet-heat__key--playfield">Playfield</span>
    </div>
  );
}
