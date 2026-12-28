/** The maps of overaim and underaim (#199): each jump at where its note was from where the cursor started, so the
 * middle is the start and the further out, the longer the jump. */
import { HEX_R, hexCells, hexCentre, hexGrid, hexSize, type Hex, type HexCell } from "./hex";

export const REACH = 420; // osu!px from the start to the maps' edge: 99 of 100 jumps are shorter
const CELL = 9; // osu!px, a hexagon's radius: larger than on the playfield's map, as these maps show twice its width
export const CLEAR_HEAT = 0.3; // a spot this hot is clearly coloured; fainter ones are what chance alone can colour

/** The hexagons' radius (osu!px) on a map drawn ``scale`` px per osu!px. */
export const jumpHexSize = (scale: number) => Math.max(CELL, hexSize(scale), HEX_R);

const inside = (h: Hex) => Math.hypot(h.x - REACH, h.y - REACH) <= REACH;

/** The map's hexagons, from its top-left corner (the start is at {@link REACH}, {@link REACH}). */
export const jumpGrid = (size: number): Hex[] => hexGrid(2 * REACH, 2 * REACH, size).filter(inside);

/** The hot misses of ``way`` by the hexagon their jump falls in (those longer than the map's edge are not drawn). */
export function jumpCells(way: { x: number[]; y: number[]; heat: number[]; ratio: number[] }, size: number): HexCell[] {
  const cells = hexCells(way.x.map((v) => v + REACH), way.y.map((v) => v + REACH), way.heat, way.ratio, size);
  return cells.filter((c) => inside({ ...c, ...hexCentre(c.q, c.r, size) }));
}

const DIRECTIONS = ["right", "down-right", "down", "down-left", "left", "up-left", "up", "up-right"];
const SECOND = 0.6; // a second direction is named with this share of the first one's misses

/** The direction (at most two) most of the clearly hot misses move in, the first first; none when nothing is hot. */
export function mainDirections(way: { x: number[]; y: number[]; heat: number[] }): string[] {
  const n = new Array<number>(8).fill(0);
  way.heat.forEach((h, i) => {
    if (h >= CLEAR_HEAT) n[(Math.round(Math.atan2(way.y[i], way.x[i]) / (Math.PI / 4)) + 8) % 8] += 1;
  });
  const order = n.map((count, i) => ({ count, name: DIRECTIONS[i] })).sort((a, b) => b.count - a.count);
  return order.slice(0, 2).filter((d) => d.count > 0 && d.count >= SECOND * order[0].count).map((d) => d.name);
}

/** Whether the misses land past the notes ("over") or short of them ("under") more often than chance would, or
 * about as often ("even"). */
export function lean(over: number, under: number): "over" | "under" | "even" {
  if (Math.abs(over - under) <= 2 * Math.sqrt(over + under)) return "even";
  return over > under ? "over" : "under";
}
