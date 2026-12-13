/**
 * Behaviour: I always see which osu! version osu! coach is analysing, the one chosen in Settings (#189). A failing
 * test here means the app broke a rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { VersionBadge } from "../app/Layout";

const state: { settings: { client: "stable" | "lazer"; client_chosen: boolean } } = {
  settings: { client: "stable", client_chosen: true },
};

vi.mock("../api/queries", () => ({ useSettings: () => ({ data: state.settings }) }));

const badge = () => render(<MemoryRouter><VersionBadge /></MemoryRouter>);

describe("The osu! version being analysed", () => {
  it("is in sight on every page, and leads to Settings to change it", () => {
    state.settings = { client: "lazer", client_chosen: true };
    badge();
    const link = screen.getByRole("link", { name: "osu!lazer" });
    expect(link).toHaveAttribute("href", "/settings");
  });

  it("says both versions are shown until I choose the one I play", () => {
    state.settings = { client: "stable", client_chosen: false };
    badge();
    expect(screen.getByRole("link", { name: "osu!stable + osu!lazer" })).toBeInTheDocument();
  });
});
