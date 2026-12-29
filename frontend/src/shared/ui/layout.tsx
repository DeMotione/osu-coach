/** Page structure: a page, its cards, the rows and tiles they stand in, a card's sections. */
import { Children, type CSSProperties, type ReactNode } from "react";

import { Hint } from "./Hint";
import { Split, type Resize } from "./Split";

// ------------------------------------------------------------------ page structure
/** A page. Its title is a heading for screen readers only: the sidebar and the toolbar show which page this is.
 * ``wide``: the page takes the whole window's width from the left, instead of a centred column (Map Pool Practice). */
export function Page({ title, wide = false, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "page page--wide" : "page"}>
      <h1 className="visually-hidden">{title}</h1>
      {children}
    </div>
  );
}

/** A section's head: its heading, the "?" that explains it, what can be done with it on the right, and ``sub``: a line
 * that belongs to the heading (the numbers of what is drawn under it). Card has one. */
export function SectionHead({ title, hint, actions, sub }: { title?: ReactNode; hint?: ReactNode; actions?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card__head">
      <div>
        {title && (
          <h2 className="card__title">
            {title}
            {hint && <Hint text={hint} />}
          </h2>
        )}
      </div>
      {actions && <div className="card__actions">{actions}</div>}
      {sub && <div className="card__sub">{sub}</div>}
    </div>
  );
}

interface CardProps {
  title?: ReactNode;
  /** What the card shows and how it is calculated: a "?" next to the title that shows it on hover / focus. */
  hint?: ReactNode;
  actions?: ReactNode;
  /** a line under the title, in the head: the numbers of what the card draws */
  sub?: ReactNode;
  foot?: ReactNode;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

export function Card({ title, hint, actions, sub, foot, children, className, style }: CardProps) {
  return (
    <section className={className ? `card ${className}` : "card"} style={style}>
      {(title || actions) && <SectionHead title={title} hint={hint} actions={actions} sub={sub} />}
      <div className="card__body">{children}</div>
      {foot && <div className="card__foot">{foot}</div>}
    </section>
  );
}

/** Two equal cards side by side (one column on narrow screens). Exactly two children, so no half row. ``joined``: the
 * two are one panel (no gap, a line between them), for cards that belong together (the tablet beside the replay).
 * ``resize``: a line between the two that the player drags to make one larger and the other smaller (#212).
 * Side by side, the two heads, the two contents and the two feet stand on shared lines, however long a heading is. */
export function Row({ children, joined = false, resize }: { children: [ReactNode, ReactNode]; joined?: boolean; resize?: Resize }) {
  const row = <div className={joined ? "row row--joined" : "row"}>{children}</div>;
  return resize ? <Split {...resize}>{row}</Split> : row;
}

export type TileCount = 1 | 2 | 3 | 4 | 6 | 8;

/** Equal tiles; the count is one whose columns divide evenly at every width. */
export function Tiles({ n, children }: { n: TileCount; children: ReactNode }) {
  const count = Children.toArray(children).length;
  if (import.meta.env.DEV && count !== n) console.warn(`<Tiles n={${n}}> got ${count} tiles`);
  return <div className={`tiles tiles--${n}`}>{children}</div>;
}

export function Section({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <div className="section">
      {title && <h3 className="section__title">{title}</h3>}
      {children}
    </div>
  );
}
