import { waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";

const saved: Schemas["PoolDraft"] = {
  rows: [
    {
      id: 4,
      map: {
        artist: "Artist",
        title: "Comet",
        difficulties: [{ md5: "a", name: "Extra", bpm: 180, ar: 9, length: 90, stars: { nm: 6.5, hr: 7, hd: 6.6, dt: 8.5 } }],
      },
      diff: 0,
      slot: "DT 1",
    },
  ],
  next_id: 5,
};
const loadPoolDraft = vi.fn(async () => saved);
vi.mock("../api/queries", () => ({ loadPoolDraft: () => loadPoolDraft(), savePoolDraft: vi.fn(), readPoolFiles: vi.fn() }));

it("opens the pool saved in the data folder when the page first opens (a reload, a restart)", async () => {
  const { poolStore } = await import("./poolStore");
  expect(poolStore.get().loaded).toBe(false); // nothing shown yet: not the upload view

  const stop = poolStore.subscribe(() => {});
  await waitFor(() => expect(poolStore.get().loaded).toBe(true));
  stop();

  expect(loadPoolDraft).toHaveBeenCalledTimes(1);
  expect(poolStore.get().rows).toEqual(saved.rows); // same maps, difficulty and slot: the pool view again
  expect(poolStore.get().nextId).toBe(5);

  poolStore.subscribe(() => {})(); // opened again: read only once
  expect(loadPoolDraft).toHaveBeenCalledTimes(1);
});
