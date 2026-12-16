import { beforeEach, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import type { PoolRow } from "./mapPool";
import { poolStore } from "./poolStore";

type Similar = Schemas["SimilarMaps"];
const api = vi.hoisted(() => ({
  findSimilarMaps: vi.fn(),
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
const answer = (title: string): Similar => ({
  comfort: 5,
  has_profile: true,
  patterns: true,
  kind: ["streams"],
  maps: [{ md5: title, beatmap_id: 1, beatmapset_id: 1, artist: "B", title, version: "V", stars: 6, mods: "DT", rate: 1.5, bpm: 180, ar: 9, length_s: 90, why: "same AR 9.0", url: "" }],
});
/** A search that answers when told to. */
function pending() {
  let resolve!: (value: Similar) => void;
  const promise = new Promise<Similar>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  poolStore.reset();
  poolStore.setRows([row(1, "DT 1"), row(2, "NM 1")]);
});

it("sending a map to the box searches with its numbers after the slot's mod, loading until it answers", async () => {
  const search = pending();
  api.findSimilarMaps.mockReturnValue(search.promise);
  poolStore.train(1);
  expect(api.findSimilarMaps).toHaveBeenCalledWith({ mod: "DT", stars: 8, bpm: 270, ar: 10.3, md5s: ["m1"], md5: "m1", rates: [1.2, 2] }, expect.any(AbortSignal));
  expect(poolStore.get().trainId).toBe(1);
  expect(poolStore.get().search?.status).toBe("loading");

  search.resolve(answer("found"));
  await vi.waitFor(() => expect(poolStore.get().search?.status).toBe("done"));
  expect(poolStore.get().search?.result?.similar.map((m) => m.title)).toEqual(["found"]);
});

it("dropping another map cancels the old search: its answer never shows", async () => {
  const first = pending();
  const second = pending();
  api.findSimilarMaps.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  poolStore.train(1);
  const oldSignal = api.findSimilarMaps.mock.calls[0][1] as AbortSignal;
  poolStore.train(2);
  expect(oldSignal.aborted).toBe(true);

  second.resolve(answer("new"));
  first.resolve(answer("old")); // late: after the new one
  await vi.waitFor(() => expect(poolStore.get().search?.status).toBe("done"));
  await Promise.resolve();
  expect(poolStore.get().trainId).toBe(2);
  expect(poolStore.get().search?.result?.similar.map((m) => m.title)).toEqual(["new"]);
});

it("emptying the box or removing its map from the pool stops the search", () => {
  api.findSimilarMaps.mockReturnValue(pending().promise);
  poolStore.train(1);
  poolStore.setRows([row(2, "NM 1")]);
  expect(poolStore.get().trainId).toBeNull();
  expect(poolStore.get().search).toBeNull();
});
