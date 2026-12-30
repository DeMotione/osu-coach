/** A grid of small pointy-top hexagons over the playfield (#199). It is only how the Aim page's map is drawn: the
 * misses are measured at their own positions on the server, and each lands in the hexagon it falls in. */

export const HEX_R = 6; // osu!px from a hexagon's centre to a corner: about 49 × 43 of them over the playfield
export const MIN_HEX_PX = 3; // but never smaller than this on the screen (px), so a pink one is easy to see
export const CLOSE_HEX_PX = 6; // nor than this up close, where there is room for larger ones (#214)
const SQRT3 = Math.sqrt(3);

/** The hexagons' radius (osu!px) on a playfield drawn ``scale`` px per osu!px: ``HEX_R``, larger where the playfield is
 * drawn small (a small tablet area) so none is under ``least`` px, in half osu!px so resizing does not make a new grid at every pixel. */
export function hexSize(scale: number, least = MIN_HEX_PX): number {
  if (!(scale > 0)) return HEX_R;
  return Math.max(HEX_R, Math.ceil((2 * least) / scale) / 2);
}

export interface Hex {
  q: number;
  r: number;
  x: number;
  y: number;
}

/** The centre of the hexagon at axial ``q``, ``r``. */
export function hexCentre(q: number, r: number, size = HEX_R): { x: number; y: number } {
  return { x: size * SQRT3 * (q + r / 2), y: size * 1.5 * r };
}

/** The hexagon a point falls in (axial coordinates). */
export function hexAt(x: number, y: number, size = HEX_R): { q: number; r: number } {
  const fq = ((SQRT3 / 3) * x - y / 3) / size;
  const fr = ((2 / 3) * y) / size;
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q: q + 0, r: r + 0 }; // no -0
}

/** Every hexagon of a grid over ``w`` × ``h`` whose centre is within a cell of it, so the edges are covered. */
export function hexGrid(w: number, h: number, size = HEX_R): Hex[] {
  const out: Hex[] = [];
  const rows = Math.ceil(h / (1.5 * size)) + 1;
  for (let r = -1; r <= rows; r++) {
    const from = Math.floor(-r / 2) - 1;
    const to = Math.ceil(w / (SQRT3 * size) - r / 2) + 1;
    for (let q = from; q <= to; q++) {
      const c = hexCentre(q, r, size);
      if (c.x >= -size && c.x <= w + size && c.y >= -size && c.y <= h + size) out.push({ q, r, ...c });
    }
  }
  return out;
}

/** A hexagon of radius ``size`` around ``x``, ``y`` as an SVG path, pointy top. */
export function hexPath(x: number, y: number, size: number): string {
  const corners = [0, 1, 2, 3, 4, 5].map((i) => {
    const a = (Math.PI / 180) * (60 * i - 90);
    return `${(x + size * Math.cos(a)).toFixed(2)},${(y + size * Math.sin(a)).toFixed(2)}`;
  });
  return `M${corners.join("L")}Z`;
}

/** A hexagon with misses in it: how many, and the hottest of their spots (heat 0–1, ratio to the usual). */
export interface HexCell extends Hex {
  misses: number;
  heat: number;
  ratio: number;
}

/** The misses at ``xs``, ``ys`` (osu!px), each with its spot's ``heat`` and ``ratio``, by the hexagon they fall in. */
export function hexCells(xs: readonly number[], ys: readonly number[], heats: readonly number[], ratios: readonly number[], size = HEX_R): HexCell[] {
  const cells = new Map<string, HexCell>();
  xs.forEach((x, i) => {
    const { q, r } = hexAt(x, ys[i], size);
    const key = `${q},${r}`;
    const cell = cells.get(key) ?? { q, r, ...hexCentre(q, r, size), misses: 0, heat: 0, ratio: 0 };
    cell.misses += 1;
    cell.heat = Math.max(cell.heat, heats[i]);
    cell.ratio = Math.max(cell.ratio, ratios[i]);
    cells.set(key, cell);
  });
  return [...cells.values()].sort((a, b) => a.heat - b.heat); // the hottest drawn last
}
