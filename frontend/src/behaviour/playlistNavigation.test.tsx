/**
 * Behaviour: going through a playlist stage's maps, five at a time (#107, #150). A failing test here means the app
 * broke a rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { StageNav } from "../components/StageNav";
import { FIRST_ROUND, HISTORY, moveRound, type Rounds } from "../lib/playlist";

const nav = (rounds: Rounds) => {
  const onMove = vi.fn();
  render(<StageNav rounds={rounds} first={0} count={5} total={50} onMove={onMove} />);
  return {
    onMove,
    back: screen.getByRole("button", { name: "Back" }),
    other: screen.getByRole("button", { name: /Other maps/ }),
  };
};

describe("going through a stage's maps", () => {
  it("shows Back and Other maps always, in the same place, so the buttons never shift under the pointer", () => {
    for (const r of [FIRST_ROUND, { at: 1, latest: 2 }, { at: 2, latest: 2 }]) {
      const { back, other } = nav(r);
      expect(back).toBeInTheDocument();
      expect(other).toBeInTheDocument();
      document.body.innerHTML = "";
    }
  });

  it("has no Forward button: Other maps is the way on, also after Back (#150)", () => {
    for (const r of [FIRST_ROUND, { at: 1, latest: 2 }, { at: 2, latest: 2 }]) {
      const { other, onMove } = nav(r);
      expect(screen.queryByRole("button", { name: "Forward" })).toBeNull();
      expect(other).toBeEnabled();
      fireEvent.click(other);
      expect(onMove).toHaveBeenCalledWith("other");
      document.body.innerHTML = "";
    }
  });

  it("turns Back off on the first group only", () => {
    expect(nav(FIRST_ROUND).back).toBeDisabled();
    document.body.innerHTML = "";
    const { back, onMove } = nav({ at: 1, latest: 2 });
    expect(back).toBeEnabled();
    fireEvent.click(back);
    expect(onMove).toHaveBeenCalledWith("back");
  });

  it("Other maps goes through the groups already seen, then to a new one, and Back goes through the last 20", () => {
    let r = FIRST_ROUND;
    for (let i = 0; i < 30; i++) r = moveRound(r, "other");
    expect(r).toEqual({ at: 30, latest: 30 });
    r = moveRound({ ...r, at: 12 }, "other"); // from an older group: the next one seen before
    expect(r).toEqual({ at: 13, latest: 30 });
    r = moveRound({ ...r, at: 30 }, "other"); // from the newest: a new one
    expect(r).toEqual({ at: 31, latest: 31 });
    for (let i = 0; i < 40; i++) r = moveRound(r, "back");
    expect(r.at).toBe(r.latest - HISTORY + 1);
    expect(HISTORY).toBe(20);
  });
});
