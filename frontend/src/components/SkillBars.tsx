import type { CSSProperties, ReactNode } from "react";

import { cx } from "../lib/cx";
import type { SkillHover } from "../lib/skillHover";
import type { SkillRow, SkillScale } from "../lib/skillRows";
import { ChartPanel, IconStar, useBubble } from "../shared";

/** Every skill as a bar on one scale, the player's level as a white line through them. Each row is a button that makes
 * the skill the focus; pointing at its name explains its number. */
export function SkillBars({ rows, scale, inStars, chosen, onChoose, levelLabel, axis, label }: {
  rows: SkillRow[];
  scale: SkillScale;
  inStars: boolean;
  chosen: string | undefined;
  onChoose: (key: string) => void;
  /** what the white line stands for */
  levelLabel: ReactNode;
  /** what the scale counts */
  axis: string;
  label: string;
}) {
  const at = (v: number) => ({ "--at": `${(Math.min(v, scale.max) / scale.max) * 100}%` }) as CSSProperties;
  return (
    <ChartPanel className="skill-bars">
      <div role="group" aria-label={label}>
        <div className="skill-bars__line skill-bars__line--top">
          <div className="skill-bars__track">
            {scale.level !== null && <span className="skill-bars__level" style={at(scale.level)}>{levelLabel}</span>}
          </div>
        </div>
        <div className="skill-bars__rows">
          <div className="skill-bars__grid" aria-hidden="true">
            <div className="skill-bars__track">
              {scale.ticks.map((t) => <i key={t} style={at(t)} />)}
              {scale.level !== null && <i className="skill-bars__me" style={at(scale.level)} />}
            </div>
          </div>
          {rows.map((r) => (
            <Row key={r.key} row={r} scale={scale} inStars={inStars} pressed={r.key === chosen} onClick={() => onChoose(r.key)} at={at} />
          ))}
        </div>
        <div className="skill-bars__line skill-bars__line--axis" aria-hidden="true">
          <div className="skill-bars__track">
            {scale.ticks.map((t) => <span key={t} className="skill-bars__tick" style={at(t)}>{t}</span>)}
          </div>
        </div>
        <p className="skill-bars__axis">{axis}</p>
      </div>
    </ChartPanel>
  );
}

function Row({ row, scale, inStars, pressed, onClick, at }: {
  row: SkillRow;
  scale: SkillScale;
  inStars: boolean;
  pressed: boolean;
  onClick: () => void;
  at: (v: number) => CSSProperties;
}) {
  const { target, bubble, show, hide } = useBubble<HTMLSpanElement>();
  const { value } = row;
  const shown = value === null ? "Not measured yet" : `${value.toFixed(scale.digits)}${row.atLeast ? "+" : ""}`;
  const below = value !== null && scale.level !== null && value < scale.level;
  // a number that would stand on the white line stands behind it
  const beside = below && scale.level! - value < scale.max * 0.09 ? scale.level! : (value ?? 0);
  return (
    <button
      type="button"
      className={cx("skill-bars__row", below && "skill-bars__row--below")}
      aria-pressed={pressed}
      aria-label={`${row.label}, ${shown}${inStars && value !== null ? " SR" : ""}. Make it your focus`}
      onClick={onClick}
    >
      <span ref={target} className="skill-bars__name" onMouseEnter={show} onMouseLeave={hide}>{row.label}</span>
      <span className="skill-bars__track">
        {value !== null && <i className="skill-bars__bar" style={at(value)} />}
        <span className={cx("skill-bars__value", value === null && "skill-bars__value--none")} style={at(beside)}>
          {shown}
          {inStars && value !== null && <IconStar />}
        </span>
      </span>
      <span ref={bubble} className="hint__bubble hint__bubble--wide" popover="manual">
        <HoverText hover={row.hover} />
      </span>
    </button>
  );
}

function HoverText({ hover }: { hover: SkillHover }) {
  return (
    <>
      <b>{hover.title}</b>
      {hover.summary && <span className="hint__line">{hover.summary}</span>}
      {hover.lines.map((l) => <span key={l} className="hint__line">{l}</span>)}
    </>
  );
}
