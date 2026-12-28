/**
 * Map Pool Practice's open pool and saved pools. The open pool is kept outside the page, so leaving it for another
 * page and coming back opens the same view, and in the data folder (``map_pool_draft.json``, ``/api/map-pool/draft``),
 * so a reload or a restart does too. Files still being read when the player leaves are added once they are read.
 * Saved pools (``/api/map-pools``) are listed on the upload view; saving a pool that was opened from the list (or
 * saved before) changes it, also under a new name, instead of adding a copy.
 */
import { useSyncExternalStore } from "react";

import type { Schemas } from "../api/client";
import {
  createSavedPool,
  deleteSavedPool,
  findSimilarMaps,
  getSavedPool,
  listSavedPools,
  loadPoolDraft,
  readPoolFiles,
  savePoolDraft,
  updateSavedPool,
} from "../api/queries";
import { addMaps, numbersWith, slotParts, tidy, type PoolRow, type Slot } from "./mapPool";

export type SavedPoolSummary = Schemas["SavedPoolSummary"];

export interface PoolState {
  /** false until the open pool has been read: the page shows nothing yet, not the upload view */
  loaded: boolean;
  rows: PoolRow[];
  /** names of the files of the last drop no map could be read from */
  skipped: string[];
  reading: boolean;
  error: string | null;
  nextId: number;
  /** the saved pool this one was opened from or saved as: saving changes it */
  poolId: string | null;
  poolName: string | null;
  /** the pool as it was last saved (see {@link poolKey}): "Saved as" shows while it hasn't changed since */
  savedKey: string | null;
  /** the Map Pools list */
  pools: SavedPoolSummary[];
  /** the row in the Map to Train box */
  trainId: number | null;
  /** a DT slot's speeds to look at (lazer's DT with a custom speed), lowest and highest */
  rates: [number, number];
  /** its search ({@link findSuggestions}), for the map as it is now (``key``: its difficulty, slot and speeds) */
  search: { key: string; status: "loading" | "done" | "error"; result: Suggestions | null; error: string | null } | null;
}

/** What the search finds for the map to train: Similar Maps and Learning Fundamentals' two steps. */
export interface Suggestions {
  similar: Schemas["MapRow"][];
  /** Learning Fundamentals, Step 1: easier patterns, about the same approach rate and BPM (lower stars) */
  step1: Schemas["MapRow"][];
  /** Step 2: the same patterns and approach rate, slower */
  step2: Schemas["MapRow"][];
  /** the map's patterns were compared (false: its .osu isn't kept, e.g. a pool read before they were) */
  patterns: boolean;
  /** what the map is made of: streams, bursts, jumps, sliders */
  kind: string[];
  /** the lists no map at the map's AR fitted: theirs are played with lazer's Difficulty Adjust set to its AR */
  adjusted: ("similar" | "step1" | "step2")[];
}

/** The map to train as the search asks for it: its numbers with its slot's mod. */
/** The speeds a DT slot looks at to start with: 1.20× (slower is barely DT) to 2.00× (the table's fastest). */
export const DEFAULT_RATES: [number, number] = [1.2, 2.0];
/** The slider's ends: the speeds the variant table has. */
export const RATE_LIMITS: [number, number] = [1.1, 2.0];

const isDt = (row: PoolRow) => !!row.slot && slotParts(row.slot).mod === "DT";

export function trainRequest(row: PoolRow, rates: [number, number] = DEFAULT_RATES): Schemas["SimilarRequest"] | null {
  const d = row.map.difficulties[row.diff];
  const n = numbersWith(row.slot, d);
  if (!d || n.stars === null) return null;
  return {
    mod: row.slot ? slotParts(row.slot).mod : "NM",
    stars: n.stars,
    bpm: n.bpm,
    ar: Math.round(n.ar * 10) / 10,
    md5s: row.map.difficulties.map((x) => x.md5),
    md5: d.md5,
    rates: isDt(row) ? rates : null,
  };
}
const trainKey = (row: PoolRow, rates: [number, number]) =>
  `${row.id}:${row.map.difficulties[row.diff]?.md5}:${row.slot ?? ""}${isDt(row) ? `:${rates.join("-")}` : ""}`;

/** The search for the map to train: one function for every list it finds. */
export async function findSuggestions(row: PoolRow, signal?: AbortSignal, rates?: [number, number]): Promise<Suggestions> {
  const req = trainRequest(row, rates);
  if (!req) throw new Error("This difficulty has no star rating, so there is nothing to compare it with.");
  const found = await findSimilarMaps(req, signal);
  return {
    similar: found.maps,
    step1: found.step1 ?? [],
    step2: found.step2 ?? [],
    patterns: found.patterns,
    kind: found.kind ?? [],
    adjusted: found.adjusted ?? [],
  };
}

const EMPTY: PoolState = {
  loaded: false,
  rows: [],
  skipped: [],
  reading: false,
  error: null,
  nextId: 1,
  poolId: null,
  poolName: null,
  savedKey: null,
  pools: [],
  trainId: null,
  search: null,
  rates: DEFAULT_RATES,
};
let searching: AbortController | null = null;

/** Searches for the map to train as it is now, unless that search is already there. A newer search cancels the
 * older one, and an older answer never shows. */
function searchFor(row: PoolRow | undefined) {
  if (!row) {
    searching?.abort();
    searching = null;
    update({ trainId: null, search: null });
    return;
  }
  const key = trainKey(row, state.rates);
  if (state.trainId === row.id && state.search?.key === key) return;
  searching?.abort();
  const mine = new AbortController();
  searching = mine;
  update({ trainId: row.id, search: { key, status: "loading", result: null, error: null } });
  findSuggestions(row, mine.signal, state.rates).then(
    (result) => {
      if (searching === mine) update({ search: { key, status: "done", result, error: null } });
    },
    (e) => {
      if (searching === mine && !mine.signal.aborted)
        update({ search: { key, status: "error", result: null, error: message(e, "The search failed.") } });
    },
  );
}
const SAVE_DELAY_MS = 400; // a burst of changes is kept once

let state: PoolState = EMPTY;
let loading: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

/** What saving keeps of the pool: its maps, their difficulties and slots. */
export const poolKey = (rows: PoolRow[]) => JSON.stringify(rows.map((r) => [r.map.difficulties.map((d) => d.md5), r.diff, r.slot]));

/** The name "Saved as" shows: the pool's, while it is as it was saved. */
export const savedAs = (s: PoolState) => (s.poolName && s.savedKey !== null && s.savedKey === poolKey(s.rows) ? s.poolName : null);

const message = (e: unknown, otherwise: string) => (e instanceof Error ? e.message : otherwise);

function update(change: Partial<PoolState> | ((s: PoolState) => Partial<PoolState>), keep = false) {
  state = { ...state, ...(typeof change === "function" ? change(state) : change) };
  listeners.forEach((l) => l());
  if (keep) keepOpenPool();
}

/** The open pool, into the data folder a moment after it changes. */
function keepOpenPool() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const { rows, nextId, poolId, poolName } = state;
    // not kept: the page still works, and the next change tries again
    Promise.resolve()
      .then(() => savePoolDraft({ rows, next_id: nextId, pool_id: poolId, pool_name: poolName }))
      .catch(() => {});
  }, SAVE_DELAY_MS);
}

/** A kept pool's rows, in slot order (a pool kept before the table sorted as soon as a slot is picked, too). */
const toRows = (rows: Schemas["PoolDraftRow"][] | undefined): PoolRow[] =>
  tidy((rows ?? []).map((r) => ({ ...r, diff: r.diff ?? 0, slot: (r.slot ?? null) as Slot | null })));
const nextIdFor = (rows: PoolRow[], nextId: number | undefined) => Math.max(nextId ?? 1, ...rows.map((r) => r.id + 1));

/** The open pool and the saved pools, read once when the page first opens. Changes made meanwhile (a drop) win. */
function load() {
  loading ??= Promise.all([
    loadPoolDraft()
      .then((draft) => {
        if (state.rows.length) return;
        const rows = toRows(draft.rows);
        update({ rows, nextId: nextIdFor(rows, draft.next_id), poolId: draft.pool_id ?? null, poolName: draft.pool_name ?? null });
      })
      .catch(() => {}),
    poolStore.refreshPools(),
  ]).then(() => update({ loaded: true }));
}

export const poolStore = {
  get: () => state,
  subscribe(listener: () => void) {
    load();
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  setRows(rows: PoolRow[]) {
    update({ rows }, true);
    // the map to train changed (another difficulty or slot: other numbers) or left the pool: search again, or empty
    if (state.trainId !== null) searchFor(rows.find((r) => r.id === state.trainId));
  },
  /** A DT slot's speeds, applied: the map to train is searched again with them. */
  setRates(rates: [number, number]) {
    update({ rates });
    const row = state.rows.find((r) => r.id === state.trainId);
    if (row && isDt(row)) searchFor(row);
  },
  /** Puts a row in the Map to Train box and searches for it. */
  train: (id: number) => searchFor(state.rows.find((r) => r.id === id)),
  clearTrain: () => searchFor(undefined),
  /** Every drop or choice of files first names those of another type, then reads the others ({@link read}). */
  skip: (files: File[]) => update({ skipped: files.map((f) => f.name), error: null }),
  async read(files: File[]) {
    update({ reading: true });
    try {
      const out = await readPoolFiles(files);
      update(
        (s) => ({
          rows: addMaps(s.rows, out.maps, s.nextId),
          nextId: s.nextId + out.maps.length,
          skipped: [...s.skipped, ...out.skipped],
        }),
        true,
      );
    } catch (e) {
      update({ error: message(e, "The files couldn't be read.") });
    } finally {
      update({ reading: false });
    }
  },
  /** Back: the upload view again, with no pool open. */
  empty: () => {
    searchFor(undefined);
    update({ rows: [], skipped: [], error: null, poolId: null, poolName: null, savedKey: null }, true);
  },

  async refreshPools() {
    try {
      update({ pools: await listSavedPools() });
    } catch {
      // the list stays as it was
    }
  },
  /** Saves the open pool under ``name``: the saved pool it came from changes (no copy), or a new one is added. */
  async save(name: string): Promise<boolean> {
    const { rows, nextId, poolId } = state;
    const body = { name: name.trim(), rows, next_id: nextId };
    try {
      const saved = poolId ? await updateSavedPool(poolId, body) : await createSavedPool(body);
      update(
        (s) => ({
          poolId: saved.id,
          poolName: saved.name,
          savedKey: poolKey(rows),
          error: null,
          pools: s.pools.some((p) => p.id === saved.id)
            ? s.pools.map((p) => (p.id === saved.id ? { id: saved.id, name: saved.name } : p))
            : [...s.pools, { id: saved.id, name: saved.name }],
        }),
        true,
      );
      return true;
    } catch (e) {
      update({ error: message(e, "The map pool couldn't be saved.") });
      return false;
    }
  },
  /** Opens a saved pool from the list: its maps, difficulties and slots. */
  async open(id: string) {
    try {
      const pool = await getSavedPool(id);
      const rows = toRows(pool.rows);
      searchFor(undefined); // another pool: its maps aren't this box's
      update(
        { rows, nextId: nextIdFor(rows, pool.next_id), poolId: pool.id, poolName: pool.name, savedKey: poolKey(rows), skipped: [], error: null },
        true,
      );
    } catch (e) {
      update({ error: message(e, "The map pool couldn't be opened.") });
      void poolStore.refreshPools();
    }
  },
  async remove(id: string) {
    try {
      await deleteSavedPool(id);
    } catch {
      // already gone: the list is read again below
    }
    update((s) => ({
      pools: s.pools.filter((p) => p.id !== id),
      ...(s.poolId === id ? { poolId: null, savedKey: null } : {}),
    }), true);
  },
  /** Tests: as when the app starts, with the open pool and the list already read. */
  reset: () => {
    searching?.abort();
    searching = null;
    loading = Promise.resolve();
    update({ ...EMPTY, loaded: true });
  },
};

export const usePoolState = () => useSyncExternalStore(poolStore.subscribe, poolStore.get);
