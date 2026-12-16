/**
 * Map Pool Practice's pool while the app is open: kept outside the page, so leaving it for another page and coming
 * back opens the same view (the upload, or the pool as it was). Files still being read when the player leaves are
 * added once they are read. A restart starts empty; saved pools come with "Save Map Pool".
 */
import { useSyncExternalStore } from "react";

import { readPoolFiles } from "../api/queries";
import { addMaps, type PoolRow } from "./mapPool";

export interface PoolState {
  rows: PoolRow[];
  /** names of the files of the last drop no map could be read from */
  skipped: string[];
  reading: boolean;
  error: string | null;
  nextId: number;
}

const EMPTY: PoolState = { rows: [], skipped: [], reading: false, error: null, nextId: 1 };

let state: PoolState = EMPTY;
const listeners = new Set<() => void>();

function update(change: Partial<PoolState> | ((s: PoolState) => Partial<PoolState>)) {
  state = { ...state, ...(typeof change === "function" ? change(state) : change) };
  listeners.forEach((l) => l());
}

export const poolStore = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  setRows: (rows: PoolRow[]) => update({ rows }),
  /** Every drop or choice of files first names those of another type, then reads the others ({@link read}). */
  skip: (files: File[]) => update({ skipped: files.map((f) => f.name), error: null }),
  async read(files: File[]) {
    update({ reading: true });
    try {
      const out = await readPoolFiles(files);
      update((s) => ({
        rows: addMaps(s.rows, out.maps, s.nextId),
        nextId: s.nextId + out.maps.length,
        skipped: [...s.skipped, ...out.skipped],
      }));
    } catch (e) {
      update({ error: e instanceof Error ? e.message : "The files couldn't be read." });
    } finally {
      update({ reading: false });
    }
  },
  /** Back / Remove all: the upload view again. */
  empty: () => update((s) => ({ rows: [], skipped: [], error: null, nextId: s.nextId })),
  /** Tests: as when the app starts. */
  reset: () => update(EMPTY),
};

export const usePoolState = () => useSyncExternalStore(poolStore.subscribe, poolStore.get);
