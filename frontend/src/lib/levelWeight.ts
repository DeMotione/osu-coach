/** How much a map counts towards the skills by its star rating: fully near the player's level, less further away
 * (backend: ``domain/player/levels.py``, ``replay_weight``; the API sends its ``band`` and ``sigma``). */
export function mapWeight(off: number, band: number, sigma: number): number {
  return Math.exp(-0.5 * (Math.max(Math.abs(off) - band, 0) / sigma) ** 2);
}
