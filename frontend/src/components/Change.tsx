import { cx } from "../lib/cx";

/** How a number moved: an arrow for up or down and by how much, coloured by what it means, not by the direction: green
 * is better, red is worse (``lowerIsBetter``: misses). ``small``: too small a change to call one. */
export function Change({ value, text, lowerIsBetter = false, small = false }: {
  value: number;
  /** by how much, without a sign */
  text: string;
  lowerIsBetter?: boolean;
  small?: boolean;
}) {
  const still = small || value === 0;
  const up = value > 0;
  const tone = still ? "flat" : up !== lowerIsBetter ? "better" : "worse";
  return (
    <span className={cx("change", `change--${tone}`)}>
      {still ? (
        <span className="visually-hidden">about the same, </span>
      ) : (
        <>
          <svg viewBox="0 0 12 10" aria-hidden="true"><path d={up ? "M6 0L12 10H0Z" : "M6 10L12 0H0Z"} /></svg>
          <span className="visually-hidden">{up ? "up " : "down "}</span>
        </>
      )}
      {text}
    </span>
  );
}
