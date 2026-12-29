import { int } from "../lib/format";
import { canGoBack, type Rounds } from "../lib/playlist";
import { Button, Hint, IconChevronLeft, IconRefresh } from "../shared";

/** Which five of a stage's ``total`` maps are on screen, with Back through the groups shown before and Other maps for
 * the next one. Back stays in place, dimmed at the first group, so the buttons never shift under the pointer. */
export function StageNav({ rounds, first, count, total, about, onMove }: {
  rounds: Rounds;
  first: number;
  count: number;
  total: number;
  /** what the stage's maps were picked by, shown on hover */
  about?: string;
  onMove: (to: "back" | "other") => void;
}) {
  const shown = `showing ${first + 1}–${first + count} of ${int(total)}`;
  return (
    <div className="stage-nav">
      <span className="stage-nav__count">{about ? <Hint text={about}>{shown}</Hint> : shown}</span>
      <Button variant="ghost" icon className="stage-nav__back" aria-label="Back" title="The maps shown before these"
        disabled={!canGoBack(rounds)} onClick={() => onMove("back")}>
        <IconChevronLeft />
      </Button>
      <Button onClick={() => onMove("other")}>
        <IconRefresh /> Other maps
      </Button>
    </div>
  );
}
