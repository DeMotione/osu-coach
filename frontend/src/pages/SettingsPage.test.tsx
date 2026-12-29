import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import SettingsPage from "./SettingsPage";

const STABLE = "C:\\Users\\Motion\\AppData\\Local\\osu!";
const LAZER = "C:\\Users\\Motion\\AppData\\Roaming\\osu";
const settings = {
  rating_engine: "comfort",
  skipped_installs: [LAZER],
  download_maps: true,
  tournament_settings: false,
  client_chosen: false,
} as Schemas["AppSettings"];
const patch = vi.fn();
const run = vi.fn();
const switchClient = vi.fn();
const start = vi.fn();
const dismiss = vi.fn();

vi.mock("../api/jobs", () => ({
  useJob: () => ({ job: undefined, running: false, error: null, run }),
  useJobs: () => ({ jobs: {}, start, dismiss }),
}));

vi.mock("../api/queries", () => ({
  useSettings: () => ({ data: settings, isPending: false, error: null }),
  useMeta: () => ({ data: { rating_engines: [{ key: "comfort", label: "Comfort Score" }, { key: "irt", label: "Star Levels (experimental)" }] } }),
  usePatchSettings: () => ({ mutate: patch, isPending: false, isSuccess: false, isError: false }),
  useSwitchClient: () => ({ mutate: switchClient, isPending: false, isError: false }),
  useInstalls: () => ({
    data: [
      { kind: "stable", root: STABLE, label: `osu!stable – ${STABLE}` },
      { kind: "lazer", root: LAZER, label: `osu!lazer – ${LAZER}` },
    ],
    isPending: false,
  }),
}));

it("chooses the osu! installs a scan reads and whether missing beatmaps are downloaded", () => {
  render(<MemoryRouter><SettingsPage /></MemoryRouter>);
  const stable = screen.getByRole("checkbox", { name: /^osu!stable/ });
  const lazer = screen.getByRole("checkbox", { name: /^osu!lazer/ });
  expect(stable).toBeChecked();
  expect(lazer).not.toBeChecked();

  fireEvent.click(lazer);
  expect(patch).toHaveBeenLastCalledWith({ skipped_installs: [] }, expect.anything());
  fireEvent.click(stable);
  expect(patch).toHaveBeenLastCalledWith({ skipped_installs: [LAZER, STABLE] }, expect.anything());

  const download = screen.getByRole("checkbox", { name: /^Download beatmaps that aren't on this computer/ });
  expect(download).toBeChecked();
  fireEvent.click(download);
  expect(patch).toHaveBeenLastCalledWith({ download_maps: false }, expect.anything());
});

it("enables tournament settings with the shared switch", () => {
  render(<MemoryRouter><SettingsPage /></MemoryRouter>);
  const tournament = screen.getByRole("checkbox", { name: /^Tournament Settings/ });
  expect(tournament).not.toBeChecked();
  fireEvent.click(tournament);
  expect(patch).toHaveBeenLastCalledWith({ tournament_settings: true }, expect.anything());
});

it("switching the engine recalculates the skills in a job, not by saving the setting alone (#157)", () => {
  render(<MemoryRouter><SettingsPage /></MemoryRouter>);
  fireEvent.click(screen.getByRole("radio", { name: "Star Levels (experimental)" }));
  expect(run).toHaveBeenCalledTimes(1);
  expect(patch).not.toHaveBeenCalledWith({ rating_engine: "irt" });
});

it("the osu! version is switched in a job, and until it is chosen none is ticked, so the one suggested can be (#189)", async () => {
  // the switch answers with the analysis job that reads and analyses the version's replays
  const job = { id: "switch", kind: "analysis", status: "running" } as Schemas["AnalysisJob"];
  switchClient.mockImplementation((_client: string, opts: { onSuccess: (res: unknown) => void }) => opts.onSuccess({ settings, job }));
  render(<MemoryRouter><SettingsPage /></MemoryRouter>);
  const version = within(screen.getByRole("radiogroup", { name: "osu! version" }));
  expect(version.getByRole("radio", { name: /osu!stable$/ })).not.toBeChecked();
  expect(version.getByRole("radio", { name: /osu!lazer$/ })).not.toBeChecked();
  expect(screen.getByText(/Not chosen yet: the replays of both versions are shown/)).toBeInTheDocument();
  fireEvent.click(version.getByRole("radio", { name: /osu!stable$/ }));
  expect(switchClient).toHaveBeenCalledWith("stable", expect.anything());
  expect(patch).not.toHaveBeenCalledWith({ client: "stable" });
  // followed like any analysis (the analysis screen covers the app meanwhile), and the last scan, of the other
  // version, isn't shown on the Replays page any more
  expect(start).toHaveBeenCalledTimes(1);
  await expect(start.mock.calls[0][0]).resolves.toBe(job);
  expect(dismiss).toHaveBeenCalledWith("scan");
});
