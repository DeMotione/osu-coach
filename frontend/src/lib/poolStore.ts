/**
 * Map Pool Practice's open pool: kept outside the page, so leaving it for another page and coming back opens the same
 * view, and saved in the data folder (``map_pool_draft.json``, ``/api/map-pool/draft``), so a reload or a restart
 * does too. Files still being read when the player leaves are added once they are read.
 */
import { useSyncExternalStore } from "react";

import { loadPoolDraft, readPoolFiles, savePoolDraft } from "../api/queries";
import { addMaps, type PoolRow, type Slot } from "./mapPool";

export interface PoolState {
  /** false until the saved pool has been read: the page shows nothing yet, not the upload view */
  loaded: boolean;
  rows: PoolRow[];
  /** names of the files of the last drop no map could be read from */
  skipped: string[];
  reading: boolean;
  error: string | null;
  nextId: number;
}

const EMPTY: PoolState = { loaded: false, rows: [], skipped: [], reading: false, error: null, nextId: 1 };
const SAVE_DELAY_MS = 400; // a burst of changes is saved once

let state: PoolState = EMPTY;
let loading: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function update(change: Partial<PoolState> | ((s: PoolState) => Partial<PoolState>), save = false) {
  state = { ...state, ...(typeof change === "function" ? change(state) : change) };
  listeners.forEach((l) => l());
  if (save) scheduleSave();
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const { rows, nextId } = state;
    // not saved: the page still works, and the next change tries again
    Promise.resolve()
      .then(() => savePoolDraft({ rows, next_id: nextId }))
      .catch(() => {});
  }, SAVE_DELAY_MS);
}

/** The saved pool, read once when the page first opens. Changes made meanwhile (a drop) win over it. */
function load() {
  loading ??= loadPoolDraft()
    .then((draft) => {
      if (state.rows.length) return;
      const rows = (draft.rows ?? []).map((r) => ({ ...r, slot: (r.slot ?? null) as Slot | null }));
      update({ rows, nextId: Math.max(draft.next_id ?? 1,...rows.map((r) => r.id + 1)) });
    })
    .catch(() => {})
    .finally(() => update({ loaded: true }));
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
      update({ error: e instanceof Error ? e.message : "The files couldn't be read." });
    } finally {
      update({ reading: false });
    }
  },
  /** Back: the upload view again. */
  empty: () => update((s) => ({ rows: [], skipped: [], error: null, nextId: s.nextId }), true),
  /** Tests: as when the app starts, with the saved pool already read. */
  reset: () => {
    loading = Promise.resolve();
    update({ ...EMPTY, loaded: true });
  },
};

export const usePoolState = () => useSyncExternalStore(poolStore.subscribe, poolStore.get);
