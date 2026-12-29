import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import { poolStore } from "../lib/poolStore";
import MapPoolPracticePage from "./MapPoolPracticePage";

const difficulty = (md5: string, name: string, nm: number): Schemas["PoolDifficulty"] => ({
  md5,
  name,
  bpm: 180,
  ar: 9,
  length: 90,
  stars: { nm, hr: nm + 0.5, hd: nm + 0.1, dt: nm + 2 },
});
const COMET: Schemas["PoolMap"] = { artist: "Artist", title: "Comet", difficulties: [difficulty("a", "Extra", 6.5), difficulty("b", "Hard", 3.7)] };
const TIDE: Schemas["PoolMap"] = { artist: "Artist", title: "Tide", difficulties: [difficulty("c", "Insane", 5.1)] };

const readPoolFiles = vi.fn();
vi.mock("../api/queries", () => ({ readPoolFiles: (files: File[]) => readPoolFiles(files) }));

beforeEach(() => {
  poolStore.reset(); // the pool outlives the page; each test starts with none
  readPoolFiles.mockReset();
  readPoolFiles.mockResolvedValue({ maps: [COMET, TIDE], skipped: [] });
});

const dropOn = (text: string, files: File[]) =>
  fireEvent.drop(screen.getByText(text).closest(".dropzone")!, { dataTransfer: { files } });
const file = (name: string) => new File(["x"], name);

async function openPool() {
  render(<MapPoolPracticePage />);
  dropOn("Drop your map pool here", [file("pool.osz")]);
  await screen.findByText("Maps in this pool");
}

it("shows the saved pools and the drop area, with no saved pools yet", () => {
  render(<MapPoolPracticePage />);
  expect(screen.getByRole("heading", { name: "Map Pools" })).toBeTruthy();
  expect(screen.getByText("No saved map pools yet.")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Add your map pool" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose files" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
});

it("shows the pool's maps once the files are read, with no difficulty name in the Map column", async () => {
  await openPool();
  expect(readPoolFiles).toHaveBeenCalledWith([expect.objectContaining({ name: "pool.osz" })]);
  expect(screen.queryByText("Add your map pool")).toBeNull();
  expect(screen.getByText("Artist – Comet")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Difficulty Extra for Artist – Comet" })).toBeTruthy();
  expect(screen.getByText("Insane")).toBeTruthy(); // one difficulty: plain text
  expect(screen.getByText("6.50 ★")).toBeTruthy();
});

it("picking a difficulty changes the row's numbers", async () => {
  await openPool();
  fireEvent.click(screen.getByRole("button", { name: "Difficulty Extra for Artist – Comet" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Pick a difficulty" })).getByText("Hard"));
  expect(screen.getByRole("button", { name: "Difficulty Hard for Artist – Comet" })).toBeTruthy();
  expect(screen.getByText("3.70 ★")).toBeTruthy();
});

it("picking a DT slot shows the numbers with DT", async () => {
  await openPool();
  fireEvent.click(screen.getByRole("button", { name: "Pick a slot for Artist – Comet" }));
  fireEvent.click(within(screen.getByRole("dialog", { name: "Pick a slot" })).getByRole("button", { name: "DT 1, free" }));
  expect(screen.getByRole("button", { name: "Slot DT 1 for Artist – Comet" })).toBeTruthy();
  expect(screen.getByText("8.50 ★")).toBeTruthy();
  expect(screen.getByText("270")).toBeTruthy();
  expect(screen.getByText("10.3")).toBeTruthy();
  expect(screen.getByText("1:00")).toBeTruthy();
});

it("Escape closes the slot picker without picking", async () => {
  await openPool();
  fireEvent.click(screen.getByRole("button", { name: "Pick a slot for Artist – Comet" }));
  fireEvent.keyDown(screen.getByRole("dialog", { name: "Pick a slot" }), { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("button", { name: "Pick a slot for Artist – Comet" })).toBeTruthy();
});

it("names the files no map could be read from", async () => {
  readPoolFiles.mockResolvedValue({ maps: [TIDE], skipped: ["broken.osz"] });
  render(<MapPoolPracticePage />);
  dropOn("Drop your map pool here", [file("notes.txt"), file("broken.osz")]);
  expect(await screen.findByText("2 files skipped")).toBeTruthy();
  expect(screen.getByText("No map could be read from notes.txt, broken.osz. Only .osu and .osz files work here.")).toBeTruthy();
  expect(readPoolFiles).toHaveBeenCalledWith([expect.objectContaining({ name: "broken.osz" })]);
});

it("stays on the upload view, saying why, when only other files are dropped", () => {
  render(<MapPoolPracticePage />);
  dropOn("Drop your map pool here", [file("notes.txt")]);
  expect(readPoolFiles).not.toHaveBeenCalled();
  expect(screen.getByText("Add your map pool")).toBeTruthy();
  expect(screen.getByText("1 file skipped")).toBeTruthy();
});

it("adds missing maps at the bottom, and the same map only once", async () => {
  await openPool();
  readPoolFiles.mockResolvedValue({ maps: [TIDE, { artist: "Other", title: "Glass", difficulties: [difficulty("d", "Expert", 6.2)] }], skipped: [] });
  dropOn("Missing a map?", [file("more.osz")]);
  await waitFor(() => expect(screen.getByText("Other – Glass")).toBeTruthy());
  expect(screen.getAllByText("Artist – Tide")).toHaveLength(1);
});

it("Back goes back to the upload view", async () => {
  await openPool();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByText("Add your map pool")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
});

it("removing the last map goes back to the upload view", async () => {
  readPoolFiles.mockResolvedValue({ maps: [TIDE], skipped: [] });
  await openPool();
  fireEvent.click(screen.getByRole("button", { name: "Remove Artist – Tide" }));
  expect(screen.getByText("Add your map pool")).toBeTruthy();
});
