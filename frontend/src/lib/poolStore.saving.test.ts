import { beforeEach, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import type { PoolRow } from "./mapPool";
import { poolStore, savedAs } from "./poolStore";

const api = vi.hoisted(() => ({
  createSavedPool: vi.fn(),
  updateSavedPool: vi.fn(),
  getSavedPool: vi.fn(),
  deleteSavedPool: vi.fn(),
  listSavedPools: vi.fn(async () => []),
  loadPoolDraft: vi.fn(async () => ({ rows: [], next_id: 1 })),
  savePoolDraft: vi.fn(async () => ({})),
  readPoolFiles: vi.fn(),
}));
vi.mock("../api/queries", () => api);

const row = (id: number, slot: PoolRow["slot"]): PoolRow => ({
  id,
  diff: 0,
  slot,
  map: { artist: "A", title: `Map ${id}`, difficulties: [{ md5: `m${id}`, name: "X", bpm: 180, ar: 9, length: 90, stars: { nm: 6, hr: 6.5, hd: 6.1, dt: 8 } }] },
});
const echo = (id: string) => async (...args: unknown[]) => ({ id, ...(args.at(-1) as Schemas["SavePool"]) });

beforeEach(() => {
  vi.clearAllMocks();
  poolStore.reset();
  poolStore.setRows([row(1, "NM 1"), row(2, null)]);
});

it("saves a new pool once, then saving it again (also renamed) changes it instead of adding a copy", async () => {
  api.createSavedPool.mockImplementation(echo("p1"));
  api.updateSavedPool.mockImplementation(echo("p1"));

  expect(await poolStore.save("  Spring Cup ")).toBe(true);
  expect(api.createSavedPool).toHaveBeenCalledWith(expect.objectContaining({ name: "Spring Cup" }));
  expect(savedAs(poolStore.get())).toBe("Spring Cup");

  poolStore.setRows([row(1, "HR 1"), row(2, "NM 1")]);
  expect(savedAs(poolStore.get())).toBeNull(); // changed since: "Saved as" goes away

  await poolStore.save("Spring Cup – Semifinals");
  expect(api.createSavedPool).toHaveBeenCalledTimes(1);
  expect(api.updateSavedPool).toHaveBeenCalledWith("p1", expect.objectContaining({ name: "Spring Cup – Semifinals" }));
  expect(poolStore.get().pools).toEqual([{ id: "p1", name: "Spring Cup – Semifinals" }]);
});

it("opening a saved pool, then saving, changes that pool", async () => {
  api.getSavedPool.mockResolvedValue({ id: "p9", name: "Autumn Open", rows: [row(5, "DT 1")], next_id: 6 });
  api.updateSavedPool.mockImplementation(echo("p9"));
  await poolStore.open("p9");
  expect(poolStore.get().rows.map((r) => r.slot)).toEqual(["DT 1"]);
  expect(savedAs(poolStore.get())).toBe("Autumn Open");

  await poolStore.save("Autumn Open");
  expect(api.updateSavedPool).toHaveBeenCalledWith("p9", expect.anything());
  expect(api.createSavedPool).not.toHaveBeenCalled();
});

it("removing a pool takes it out of the list", async () => {
  api.createSavedPool.mockImplementation(echo("p1"));
  await poolStore.save("Spring Cup");
  poolStore.empty();
  await poolStore.remove("p1");
  expect(api.deleteSavedPool).toHaveBeenCalledWith("p1");
  expect(poolStore.get().pools).toEqual([]);
});
