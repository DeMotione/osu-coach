import type { Schemas } from "../api/client";
import { goalNumber } from "../lib/goals";
import { IconStar } from "../shared";

/** A goal's number in its unit: stars with a star after them (read out as "stars"), a score as it is. */
export function GoalValue({ value, unit, digits = 1 }: { value: number | null; unit: Schemas["GoalOut"]["unit"]; digits?: number }) {
  return (
    <>
      {goalNumber(value, unit, digits)}
      {unit === "stars" && value !== null && <IconStar role="img" aria-hidden={false} aria-label="stars" />}
    </>
  );
}
