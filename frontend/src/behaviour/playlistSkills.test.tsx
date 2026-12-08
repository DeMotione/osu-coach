/**
 * Behaviour: the skills Goals & Training → Playlist for a skill offers. A failing test here means the app broke a
 * rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RecommendationControls } from "../components/RecommendationControls";

const measured = { aim: 50, speed: 60, sliders: 55, accuracy: 45, reading: 40, consistency: 30 };
const STAR_SCALE = ["aim", "flow_aim", "speed", "stamina", "accuracy", "sliders", "reading"];

const targets = () => within(screen.getByRole("combobox", { name: "Target skill" })).getAllByRole("option").map((o) => o.textContent);

describe("Playlist for a skill", () => {
  it("offers no consistency playlist under Star Levels, in the target skills or in Fine-tune (#166)", () => {
    // consistency isn't on the star scale: Star Levels has no star level to make its playlist around
    const onApply = vi.fn();
    render(<RecommendationControls current="reading" skills={STAR_SCALE} measured={measured} comfort={6.6}
      levels={{ reading: 6.95 }} initial={{ skill: "consistency" }} onApply={onApply} />);
    expect(targets()).not.toContain("Consistency");
    expect(screen.getByRole("combobox", { name: "Target skill" })).toHaveValue("reading");
    fireEvent.click(screen.getByRole("button", { name: /Fine-tune/ }));
    expect(screen.queryByRole("checkbox", { name: /Consistency/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show maps" }));
    expect(onApply).toHaveBeenLastCalledWith(expect.objectContaining({ skill: "reading" }));
  });

  it("still offers a consistency playlist under Comfort Score", () => {
    render(<RecommendationControls current="aim" skills={[...STAR_SCALE, "consistency"]} measured={measured} comfort={6.6} onApply={vi.fn()} />);
    expect(targets()).toContain("Consistency");
  });
});
