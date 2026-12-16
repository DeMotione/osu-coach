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
  getSavedPool,
  listSavedPools,
  loadPoolDraft,
  readPoolFiles,
  savePoolDraft,
  updateSavedPool,
} from "../api/queries";
import { addMaps, type PoolRow, type Slot } from "./mapPool";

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
};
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

const toRows = (rows: Schemas["PoolDraftRow"][] | undefined): PoolRow[] =>
  (rows ?? []).map((r) => ({ ...r, diff: r.diff ?? 0, slot: (r.slot ?? null) as Slot | null }));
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
  setRows: (rows: PoolRow[]) => update({ rows }, true),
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
  empty: () => update({ rows: [], skipped: [], error: null, poolId: null, poolName: null, savedKey: null }, true),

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
    loading = Promise.resolve();
    update({ ...EMPTY, loaded: true });
  },
};

export const usePoolState = () => useSyncExternalStore(poolStore.subscribe, poolStore.get);
