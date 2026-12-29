/** The miss rate by the direction a jump moves in: eight pieces around the note, the longer the more misses, the player's
 * average as a dashed ring. */
import { share, times, type Judged } from "../lib/verdict";
import { capital, jumpDirection } from "../lib/aimWords";
import { cx } from "../lib/cx";

const LONGEST = 100; // the longest piece
const HUB = 16; // the hole in the middle
const LABEL = 112; // where the numbers stand
const HALF = 19.4; // half a piece's angle: a small gap to the next one
const ANGLE: Record<string, number> = { right: 0, "down-right": 45, down: 90, "down-left": 135, left: 180, "up-left": 225, up: 270, "up-right": 315 };

const at = (r: number, degrees: number) => {
  const a = (degrees * Math.PI) / 180;
  return `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
};

function piece(r: number, angle: number): string {
  const [from, to] = [angle - HALF, angle + HALF];
  return `M${at(HUB, from)}L${at(r, from)}A${r} ${r} 0 0 1 ${at(r, to)}L${at(HUB, to)}A${HUB} ${HUB} 0 0 0 ${at(HUB, from)}Z`;
}

const number = (g: Judged) => (g.standing === "few" ? `${share(g.rate)}?` : share(g.rate));

export function DirectionWheel({ groups, label }: { groups: Judged[]; label: string }) {
  const shown = groups.filter((g) => g.rate !== null && g.label in ANGLE);
  const usual = groups.find((g) => g.usual !== null)?.usual ?? null;
  // a direction with too few jumps can't make the others small
  const top = Math.max(...shown.filter((g) => g.standing !== "few").map((g) => g.rate ?? 0), usual ?? 0, 0.001);
  const long = (rate: number) => Math.min(LONGEST, Math.max(HUB + 2, (rate / top) * LONGEST));
  return (
    <svg className="wheel" viewBox="-215 -122 430 244" role="img" aria-label={label}>
      {shown.map((g) => {
        const angle = ANGLE[g.label];
        const [x, y] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
        const side = Math.abs(x) < 0.01 ? "middle" : x > 0 ? "start" : "end";
        const slant = Math.abs(x) > 0.01 && Math.abs(y) > 0.01;
        return (
          <g key={g.label} className={cx("wheel__part", `wheel__part--${g.standing}`)}>
            <title>{tip(g)}</title>
            <path d={piece(long(g.rate ?? 0), angle)} />
            <text x={x * (slant ? LABEL * 1.188 : LABEL)} y={y * (slant ? LABEL : LABEL - 6) + 6} textAnchor={side}>
              {number(g)}
              <tspan dx="6">{capital(g.label)}</tspan>
            </text>
          </g>
        );
      })}
      {usual !== null && usual > 0 && <circle className="wheel__average" r={long(usual)} />}
    </svg>
  );
}

function tip(g: Judged): string {
  const n = `${Math.round(g.n)} jumps`;
  if (g.standing === "few") return `${capital(jumpDirection(g.label))}: ${share(g.rate)} missed. Only ${n}: too few to tell.`;
  return `${capital(jumpDirection(g.label))}: ${share(g.rate)} missed of ${n}, ${times(g.ratio)} your average (${share(g.usual)}).`;
}
