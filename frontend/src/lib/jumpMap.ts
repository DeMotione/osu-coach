/** The maps of overaim and underaim (#199, #215): the circle in the middle, and around it where the missed clicks landed. */

export const REACH = 2.2; // circle radii from the middle to a map's edge: nearly every miss lands nearer
export const CLEAR_HEAT = 0.3; // a spot this hot is clearly coloured; fainter ones are what chance alone can colour

const DIRECTIONS = ["right", "down-right", "down", "down-left", "left", "up-left", "up", "up-right"];
const SECOND = 0.6; // a second direction is named with this share of the first one's misses

/** A direction clearly missed more than usual: ``turn``: eighths of a turn clockwise from the right; the hottest of its
 * misses' ``heat`` (0–1) and ``ratio`` to the usual. */
export interface MainDirection {
  name: string;
  turn: number;
  misses: number;
  heat: number;
  ratio: number;
}

/** The direction (at most two) most of the clearly hot misses move in, the first first; none when nothing is hot. */
export function mainDirections(way: { x: number[]; y: number[]; heat: number[]; ratio: number[] }): MainDirection[] {
  const all = DIRECTIONS.map((name, turn) => ({ name, turn, misses: 0, heat: 0, ratio: 0 }));
  way.heat.forEach((h, i) => {
    if (h < CLEAR_HEAT) return;
    const d = all[(Math.round(Math.atan2(way.y[i], way.x[i]) / (Math.PI / 4)) + 8) % 8];
    d.misses += 1;
    d.heat = Math.max(d.heat, h);
    d.ratio = Math.max(d.ratio, way.ratio[i]);
  });
  const order = all.sort((a, b) => b.misses - a.misses);
  return order.slice(0, 2).filter((d) => d.misses > 0 && d.misses >= SECOND * order[0].misses);
}

/** The side of the circle, an eighth of a turn wide around ``turn``, from its edge (radius 1) to the map's, as an SVG
 * path around the origin. */
export function sidePath(turn: number): string {
  const at = (r: number, eighths: number) => {
    const a = (eighths * Math.PI) / 4;
    return `${(r * Math.cos(a)).toFixed(4)} ${(r * Math.sin(a)).toFixed(4)}`;
  };
  const [from, to] = [turn - 0.5, turn + 0.5];
  return `M${at(1, from)}L${at(REACH, from)}A${REACH} ${REACH} 0 0 1 ${at(REACH, to)}L${at(1, to)}A1 1 0 0 0 ${at(1, from)}Z`;
}

/** Where a click is drawn: where it landed, one past the map's edge just inside it. */
export function landedAt(x: number, y: number): { x: number; y: number } {
  const far = Math.hypot(x, y) / (REACH - 0.08);
  return far > 1 ? { x: x / far, y: y / far } : { x, y };
}

/** Whether the misses land past the notes ("over") or short of them ("under") more often than chance would, or
 * about as often ("even"). */
export function lean(over: number, under: number): "over" | "under" | "even" {
  if (Math.abs(over - under) <= 2 * Math.sqrt(over + under)) return "even";
  return over > under ? "over" : "under";
}
