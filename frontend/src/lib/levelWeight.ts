/** How much a map counts towards the skills by its star rating: fully near the player's level, less further away
 * (backend: ``domain/player/levels.py``, ``replay_weight``; the API sends its ``band`` and ``sigma``). */
export function mapWeight(off: number, band: number, sigma: number): number {
  return Math.exp(-0.5 * (Math.max(Math.abs(off) - band, 0) / sigma) ** 2);
}

/** The first half star above the level from where a map counts almost nothing (under 1 in 200). */
export function countsNothingFrom(level: number, band: number, sigma: number): number {
  const off = band + sigma * Math.sqrt(-2 * Math.log(0.005));
  return Math.ceil((level + off) * 2) / 2;
}
