import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import type { RecommendationOptions } from "../components/RecommendationControls";
import PracticePage from "./PracticePage";

const NAMES: Record<string, string> = { flow_aim: "Spaced streams", stamina: "Stamina" };

/** The server's answers change when a new play is analysed. */
const server = vi.hoisted(() => ({ plays: 0, done: [] as Schemas["CompletedMap"][], hide: vi.fn() }));

/** A playlist per skill: one stage of 12 maps, so it has a second group of five. */
function playlist(skill: string): Schemas["Playlist"] {
  const maps = Array.from({ length: 12 }, (_, i) => ({
    md5: `${skill}-${server.plays}-${i}`.padEnd(32, "0"), beatmap_id: i + 1, beatmapset_id: i + 1,
    artist: "Artist", title: `${NAMES[skill]} map ${i + 1}${server.plays ? ` after ${server.plays} plays` : ""}`, version: "Hard",
    stars: 6, mods: "", rate: 1, bpm: 200, ar: 9, length_s: 120, why: NAMES[skill], url: `https://osu.ppy.sh/beatmaps/${i + 1}`,
  }));
  return {
    skill, has_profile: true, comfort: 6.27, collection_name: `osu-coach: ${NAMES[skill]} (6.3★)`,
    preferred_client: "lazer", measured_abilities: { flow_aim: 52, stamina: 54.6 }, skill_adjusted_stars: 6.3,
    stages: [{ stage: "Comfort", goal: "", maps, eligible: maps.length, target_stars: 6.3, target_demand: 50 }],
  } as unknown as Schemas["Playlist"];
}

vi.mock("../api/queries", () => ({
  // the default playlist is for the weakest skill
  usePlaylist: (options: RecommendationOptions) => ({ data: playlist(options.skill ?? "flow_aim"), isPending: false, error: null, refetch: () => Promise.resolve({ data: undefined }) }),
  useSettings: () => ({ data: null }),
  useHideMaps: () => ({ mutate: server.hide, isPending: false }),
  useMeta: () => ({ data: null }),
  useCompletedMaps: () => ({ data: server.done }),
}));

vi.mock("../api/jobs", () => ({
  useJob: () => ({ job: undefined, running: false, error: null, run: vi.fn(), cancel: vi.fn(), dismiss: vi.fn() }),
}));

vi.mock("../components/ExportPanel", () => ({
  ExportPanel: ({ name, maps }: { name: string; maps: unknown[] }) => <><code>{name}</code><p>{maps.length} to send</p></>,
}));
// the page's other parts have their own data
vi.mock("../components/PracticeFrame", async (load) => ({
  ...(await load<object>()),
  PracticeFrame: ({ tabs, send, form, onPractise, children }: Record<"tabs" | "send" | "form" | "children", ReactNode> & { onPractise: (skill: string) => void }) => (
    <>{tabs}{send}{form}{children}<button type="button" onClick={() => onPractise("stamina")}>Practise stamina</button></>
  ),
}));
vi.mock("../lib/weakest", () => ({ useWeakestSkill: () => ({ skill: "flow_aim", pending: false }) }));
vi.mock("../components/PlanPlays", () => ({ ComeBack: () => null }));
vi.mock("../components/StreamLengths", () => ({ StreamLengths: () => null, StaminaText: () => null }));
vi.mock("./PlayGoalsPage", () => ({ PlayGoal: ({ tabs }: { tabs: ReactNode }) => tabs }));

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  server.plays = 0;
  server.done = [];
  server.hide.mockReset();
});

const collection = () => screen.getByText(/^osu-coach: /).textContent;

it("keeps the playlist made for a skill when going to the other tab and back (#107)", () => {
  render(<MemoryRouter initialEntries={["/practice"]}><PracticePage /></MemoryRouter>);
  expect(collection()).toBe("osu-coach: Spaced streams (6.3★)");

  fireEvent.change(screen.getByRole("combobox", { name: /Target skill/ }), { target: { value: "stamina" } });
  fireEvent.click(screen.getByRole("button", { name: "Show maps" }));
  fireEvent.click(screen.getByRole("button", { name: /Other maps/ }));
  expect(collection()).toBe("osu-coach: Stamina (6.3★)");
  expect(screen.getByText(/showing 6–10 of 12/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("tab", { name: "FC a map" }));
  expect(screen.queryByText(/^osu-coach: /)).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "A skill" }));

  expect(collection()).toBe("osu-coach: Stamina (6.3★)");
  expect(screen.getByRole("combobox", { name: /Target skill/ })).toHaveValue("stamina");
  expect(screen.getByText(/showing 6–10 of 12/)).toBeInTheDocument();
  expect(screen.getByRole("table", { name: "Maps" })).toHaveTextContent("Stamina map 6A");
});

it("keeps it when leaving the page and coming back", () => {
  const page = render(<MemoryRouter initialEntries={["/practice"]}><PracticePage /></MemoryRouter>);
  fireEvent.change(screen.getByRole("combobox", { name: /Target skill/ }), { target: { value: "stamina" } });
  fireEvent.click(screen.getByRole("button", { name: "Show maps" }));
  fireEvent.click(screen.getByRole("button", { name: /Other maps/ }));
  page.unmount();

  render(<MemoryRouter initialEntries={["/practice"]}><PracticePage /></MemoryRouter>);
  expect(collection()).toBe("osu-coach: Stamina (6.3★)");
  expect(screen.getByText(/showing 6–10 of 12/)).toBeInTheDocument();
});

it("starts with the best maps again when a new playlist is made", () => {
  render(<MemoryRouter initialEntries={["/practice"]}><PracticePage /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: /Other maps/ }));
  expect(screen.getByText(/showing 6–10 of 12/)).toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: /Target skill/ }), { target: { value: "stamina" } });
  fireEvent.click(screen.getByRole("button", { name: "Show maps" }));
  expect(screen.getByText(/showing 1–5 of 12/)).toBeInTheDocument();
});

it("keeps the maps of a playlist made until Show maps is pressed again, and says when plays changed it", () => {
  render(<MemoryRouter initialEntries={["/practice"]}><PracticePage /></MemoryRouter>);
  fireEvent.change(screen.getByRole("combobox", { name: /Target skill/ }), { target: { value: "stamina" } });
  fireEvent.click(screen.getByRole("button", { name: "Show maps" }));
  fireEvent.click(screen.getByRole("button", { name: /Other maps/ }));

  server.plays = 1; // a new play is analysed: the server's playlist is another one now
  fireEvent.click(screen.getByRole("tab", { name: "FC a map" }));
  fireEvent.click(screen.getByRole("tab", { name: "A skill" }));
  const table = () => screen.getByRole("table", { name: "Maps" });
  expect(table()).toHaveTextContent("Stamina map 6A");
  expect(table()).not.toHaveTextContent("after 1 plays");
  expect(screen.getByText(/showing 6–10 of 12/)).toBeInTheDocument();
  expect(screen.getByText(/made before your latest plays were analysed/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Show maps" }));
  expect(table()).toHaveTextContent("Stamina map 1 after 1 plays");
  expect(screen.getByText(/showing 1–5 of 12/)).toBeInTheDocument();
  expect(screen.queryByText(/made before your latest plays were analysed/)).toBeNull();
});

it("marks a map finished since the playlist was made; making it again leaves it out, under Completed maps", () => {
  render(<MemoryRouter initialEntries={["/practice"]}><PracticePage /></MemoryRouter>);
  fireEvent.change(screen.getByRole("combobox", { name: /Target skill/ }), { target: { value: "stamina" } });
  fireEvent.click(screen.getByRole("button", { name: "Show maps" }));
  fireEvent.click(screen.getByRole("button", { name: /Other maps/ }));
  expect(screen.queryByText("Completed")).toBeNull();

  // map 7 of the five on screen is finished and analysed
  const [map] = playlist("stamina").stages[0].maps.slice(6, 7);
  server.plays = 1;
  server.done = [{ ...map, played_at: "2026-11-11T10:00:00Z" }];
  fireEvent.click(screen.getByRole("tab", { name: "FC a map" }));
  fireEvent.click(screen.getByRole("tab", { name: "A skill" }));
  const table = () => screen.getByRole("table", { name: "Maps" });
  expect(screen.getByText(/showing 6–10 of 12/)).toBeInTheDocument();
  const row = within(table()).getByTitle("Artist – Stamina map 7 [Hard]").closest("tr")!;
  expect(row).toHaveTextContent("Completed");
  expect(table().querySelectorAll(".map-done")).toHaveLength(1);
  expect(screen.getByText(/You completed 1 map of this playlist/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "1 completed map" }));
  expect(screen.getByRole("table", { name: "Completed maps" })).toHaveTextContent("Stamina map 7");

  fireEvent.click(screen.getByRole("button", { name: "Show maps" }));
  expect(table()).not.toHaveTextContent("Completed");
  expect(screen.queryByText(/You completed/)).toBeNull();
  expect(screen.getByRole("table", { name: "Completed maps" })).toHaveTextContent("Stamina map 7");
});

it("keeps the playlist when osu! coach is started again, without the maps checked as completed", () => {
  const page = render(<MemoryRouter initialEntries={["/practice"]}><PracticePage /></MemoryRouter>);
  fireEvent.change(screen.getByRole("combobox", { name: /Target skill/ }), { target: { value: "stamina" } });
  fireEvent.click(screen.getByRole("button", { name: "Show maps" }));
  fireEvent.click(screen.getByRole("button", { name: /Other maps/ }));
  const [map] = playlist("stamina").stages[0].maps.slice(6, 7);
  server.plays = 1;
  server.done = [{ ...map, played_at: "2026-11-11T10:00:00Z" }];
  page.unmount();

  // another page and back in the same session: map 7 stays, checked
  const again = render(<MemoryRouter initialEntries={["/practice"]}><PracticePage /></MemoryRouter>);
  const table = () => screen.getByRole("table", { name: "Maps" });
  expect(within(table()).getByTitle("Artist – Stamina map 7 [Hard]").closest("tr")).toHaveTextContent("Completed");
  again.unmount();

  sessionStorage.clear(); // osu! coach closed and started again
  render(<MemoryRouter initialEntries={["/practice"]}><PracticePage /></MemoryRouter>);
  expect(collection()).toBe("osu-coach: Stamina (6.3★)");
  expect(screen.getByText(/showing 6–10 of 11/)).toBeInTheDocument();
  expect(table()).not.toHaveTextContent("Stamina map 7A");
  expect(table()).toHaveTextContent("Stamina map 8A");
  expect(table()).not.toHaveTextContent("Completed");
});

const open = (at = "/practice") => render(<MemoryRouter initialEntries={[at]}><PracticePage /></MemoryRouter>);

it("a link from Practise this makes the skill's playlist at once", () => {
  open("/practice?skill=stamina");
  expect(collection()).toBe("osu-coach: Stamina (6.3★)");
  expect(screen.getByRole("combobox", { name: "Target skill" })).toHaveValue("stamina");
});

it("marks the maps a choice would change until it is set back, and searches only with Show maps", () => {
  open();
  const skill = screen.getByRole("combobox", { name: "Target skill" });
  expect(screen.queryByText("Other skill")).toBeNull();
  fireEvent.change(skill, { target: { value: "stamina" } });
  expect(screen.getAllByText("Other skill")).toHaveLength(5);
  expect(screen.getByText("5 of the 5 maps below will change.")).toBeInTheDocument();
  expect(collection()).toBe("osu-coach: Spaced streams (6.3★)");
  fireEvent.change(skill, { target: { value: "flow_aim" } });
  expect(screen.queryByText("Other skill")).toBeNull();
  expect(screen.queryByText(/maps below/)).toBeNull();
  fireEvent.change(skill, { target: { value: "stamina" } });
  fireEvent.click(screen.getByRole("button", { name: "Show maps" }));
  expect(screen.queryByText("Other skill")).toBeNull();
  expect(screen.queryByText(/maps below/)).toBeNull();
});

it("a map removed from the suggestions leaves the screen and stays away; one that can't be removed stays", () => {
  const page = open();
  const table = () => screen.getByRole("table", { name: "Maps" });
  const button = () => screen.getAllByRole("button", { name: "Remove the map from suggestions" })[2];
  server.hide.mockImplementationOnce((_md5s: string[], on: { onError: (e: Error) => void }) => on.onError(new Error("No room.")));
  fireEvent.click(button());
  expect(screen.getByRole("alert")).toHaveTextContent("The map could not be removed and stays in the list. No room.");
  expect(table()).toHaveTextContent("Spaced streams map 3A");

  server.hide.mockImplementationOnce((_md5s: string[], on: { onSuccess: () => void }) => on.onSuccess());
  fireEvent.click(button());
  expect(server.hide.mock.calls[1][0]).toEqual(["flow_aim-0-2".padEnd(32, "0")]);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(table()).not.toHaveTextContent("Spaced streams map 3A");
  expect(screen.getByText(/showing 1–5 of 11/)).toBeInTheDocument();
  expect(screen.getByText("5 to send")).toBeInTheDocument();
  page.unmount();
  open();
  expect(table()).not.toHaveTextContent("Spaced streams map 3A");
});

it("a tip's Practise button makes the plan for its skill, and the controls show it", () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "Practise stamina" }));
  expect(collection()).toBe("osu-coach: Stamina (6.3★)");
  expect(screen.getByRole("combobox", { name: "Target skill" })).toHaveValue("stamina");
  expect(screen.queryByText("Other skill")).toBeNull();
});
