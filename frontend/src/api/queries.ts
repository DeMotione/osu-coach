/** Data hooks: one per endpoint, with the query keys they share. */
import { keepPreviousData, useMutation, useQuery, useQueryClient, type Query, type QueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import { ApiError, api, unwrap, type Job, type Schemas } from "./client";

const keys = {
  meta: ["meta"] as const,
  health: ["health"] as const,
  settings: ["settings"] as const,
  setup: ["setup"] as const,
  installs: ["installs"] as const,
  library: ["library"] as const,
  selection: ["selection"] as const,
  analysis: ["analysis"] as const,
  profile: ["profile"] as const,
  check: ["check"] as const,
  progress: ["progress"] as const,
  goals: ["goals"] as const,
  maps: ["maps"] as const,
  playlists: ["playlists"] as const,
  exports: ["exports"] as const,
  playGoals: ["play-goals"] as const,
  skins: ["skins"] as const,
};

const RESTORE_POLL_MS = 700;

const WATCHED = new Set<unknown>(["playback", "music"]);

/** The replay being watched and its music, once loaded: a file on disk, the same after a scan or an analysis. Asking
 * for it again would drop frames of the playing replay, and could start it (and its music) anew. */
const watched = (q: Query) => q.queryKey[0] === keys.check[0] && WATCHED.has(q.queryKey[1]) && q.state.status === "success";

const invalidateAll = (qc: QueryClient, queryKeys: readonly (readonly string[])[]) =>
  Promise.all(queryKeys.map((queryKey) => qc.invalidateQueries({ queryKey, predicate: (q) => !watched(q) }))).then(() => undefined);

/** Everything that is built from the analysed replays. */
export function invalidateResults(qc: QueryClient): Promise<void> {
  return invalidateAll(qc, [keys.profile, keys.analysis, keys.progress, keys.goals, keys.maps, keys.playlists, keys.exports, keys.check, keys.playGoals]);
}

export function invalidateLibrary(qc: QueryClient): Promise<void> {
  // a scan finds replays of finished maps too: the completed maps follow it
  return invalidateAll(qc, [keys.library, keys.selection, keys.check, completedKey]);
}

// ------------------------------------------------------------------ system and settings
export const useMeta = () =>
  useQuery({ queryKey: keys.meta, queryFn: () => unwrap(api.GET("/api/meta")), staleTime: Infinity });

export const useHealth = () =>
  useQuery({
    queryKey: keys.health,
    queryFn: () => unwrap(api.GET("/api/health")),
    refetchInterval: (q) => (q.state.status === "error" ? 3000 : 30000),
    retry: false,
  });

export const usePlayGoalOptions = () =>
  useQuery({ queryKey: keys.playGoals, queryFn: () => unwrap(api.GET("/api/play-goals")) });

export const useSettings = () =>
  useQuery({ queryKey: keys.settings, queryFn: () => unwrap(api.GET("/api/settings")), staleTime: 60_000 });

type SettingsPatch = Schemas["SettingsPatch"];

/** Change remembered choices; choices the profile depends on rebuild every page. */
export function usePatchSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: SettingsPatch) => unwrap(api.PATCH("/api/settings", { body: patch })),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: keys.settings });
      const before = qc.getQueryData<Schemas["AppSettings"]>(keys.settings);
      if (before) qc.setQueryData(keys.settings, { ...before, ...stripUndefined(patch) });
      return { before };
    },
    onError: (_e, _patch, ctx) => {
      if (ctx?.before) qc.setQueryData(keys.settings, ctx.before);
    },
    onSuccess: (settings, patch) => {
      qc.setQueryData(keys.settings, settings);
      if ("player" in patch || "client" in patch) void qc.invalidateQueries({ queryKey: keys.playGoals });
      // the osu! version: the setup shows it, and the map lists' exports open on it (#189)
      if ("client" in patch)
        for (const queryKey of [keys.setup, keys.maps, keys.playlists, keys.exports]) void qc.invalidateQueries({ queryKey });
      // the change is done once the pages built from the profile have been recalculated: until then it is pending
      if ("replay_set" in patch || "level_override" in patch || "rating_engine" in patch) return invalidateResults(qc);
    },
  });
}

/** Switch the osu! version played (#189). It is saved at once and every page then shows that version's plays only;
 * the answer's job (a scan, or an analysis when something was analysed) reads them in: follow it (useJobs().start). */
export function useSwitchClient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (client: Schemas["ClientChoice"]["client"]) => unwrap(api.POST("/api/settings/client", { body: { client } })),
    onSuccess: (res) => {
      qc.setQueryData(keys.settings, res.settings);
      for (const queryKey of [keys.setup, keys.library, keys.selection]) void qc.invalidateQueries({ queryKey });
      void invalidateResults(qc);
    },
  });
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export const useSetup = () => useQuery({ queryKey: keys.setup, queryFn: () => unwrap(api.GET("/api/setup")) });

export function useSaveSetup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (setup: Schemas["SetupUpdate"]) => unwrap(api.PUT("/api/setup", { body: setup })),
    onSuccess: (setup) => {
      qc.setQueryData(keys.setup, setup);
      void qc.invalidateQueries({ queryKey: keys.settings });
      void qc.invalidateQueries({ queryKey: keys.profile });
    },
  });
}

// ------------------------------------------------------------------ replays
export const useInstalls = () =>
  useQuery({ queryKey: keys.installs, queryFn: () => unwrap(api.GET("/api/installs")), staleTime: Infinity });

/** Remember an osu! folder that wasn't found automatically; it is listed with the found installs from then on. */
export function useAddInstall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (path: string) => unwrap(api.POST("/api/installs", { body: { path } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.installs }),
  });
}

export const useLibrary = () => useQuery({ queryKey: keys.library, queryFn: () => unwrap(api.GET("/api/library")) });

/** Forget the replay files added by hand (they are kept across scans otherwise). */
export function useForgetFiles() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.DELETE("/api/library/files")),
    onSuccess: (library) => {
      qc.setQueryData(keys.library, library);
      void invalidateLibrary(qc);
    },
  });
}

type SelectionParams = {
  player?: string | null;
  latest: Schemas["Latest"];
  date_range: Schemas["AppSettings"]["date_range"];
  date_from?: string | null;
  date_to?: string | null;
};

export const useSelection = (params: SelectionParams, enabled: boolean) =>
  useQuery({
    queryKey: [...keys.selection, params],
    queryFn: () =>
      unwrap(
        api.GET("/api/library/selection", {
          params: {
            query: {
              player: params.player ?? undefined,
              latest: params.latest,
              date_range: params.date_range,
              date_from: params.date_from ?? undefined,
              date_to: params.date_to ?? undefined,
            },
          },
        }),
      ),
    enabled,
    placeholderData: keepPreviousData,
  });

/** Polled while the last session is being restored at start-up, so its end is seen quickly (see ``JobsProvider``). */
export const useAnalysisStatus = () =>
  useQuery({
    queryKey: keys.analysis,
    queryFn: () => unwrap(api.GET("/api/analysis")),
    refetchInterval: (q) => (q.state.data?.restoring ? RESTORE_POLL_MS : false),
  });

/** Files sent as ``files`` of a multipart form (openapi-fetch doesn't send files). */
async function postFiles<T>(path: string, files: File[]): Promise<T> {
  const form = new FormData();
  for (const f of files) form.append("files", f, f.name);
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", body: form });
  } catch {
    throw new ApiError(0, "offline", "osu! coach isn't running.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, body?.code ?? "error", body?.detail ?? "Upload failed.");
  return body as T;
}

export const uploadFiles = (files: File[]) => postFiles<Schemas["UploadedFile"][]>("/api/uploads", files);

/** Map Pool Practice: the maps of a pool's .osu / .osz files, read (and their stars calculated), not stored. */
export const readPoolFiles = (files: File[]) => postFiles<Schemas["PoolFiles"]>("/api/map-pool/files", files);
/** The pool open on Map Pool Practice, kept in the data folder across reloads and restarts. */
export const loadPoolDraft = () => unwrap(api.GET("/api/map-pool/draft"));
export const savePoolDraft = (draft: Schemas["PoolDraft"]) => unwrap(api.PUT("/api/map-pool/draft", { body: draft }));
/** Maps of the bundled pool that play like a pool map with its slot's mod (``signal``: a newer search cancels it). */
export const findSimilarMaps = (req: Schemas["SimilarRequest"], signal?: AbortSignal) =>
  unwrap(api.POST("/api/map-pool/similar", { body: req, signal }));
/** Saved map pools (``map_pools.json`` in the data folder). */
export const listSavedPools = () => unwrap(api.GET("/api/map-pools"));
export const getSavedPool = (id: string) => unwrap(api.GET("/api/map-pools/{pool_id}", { params: { path: { pool_id: id } } }));
export const createSavedPool = (pool: Schemas["SavePool"]) => unwrap(api.POST("/api/map-pools", { body: pool }));
export const updateSavedPool = (id: string, pool: Schemas["SavePool"]) =>
  unwrap(api.PUT("/api/map-pools/{pool_id}", { params: { path: { pool_id: id } }, body: pool }));
export const deleteSavedPool = (id: string) =>
  unwrap(api.DELETE("/api/map-pools/{pool_id}", { params: { path: { pool_id: id } } }));

// ------------------------------------------------------------------ analysis pages
const page = <T>(name: string, fn: () => Promise<T>) =>
  ({ queryKey: [...keys.profile, name], queryFn: fn, staleTime: 5 * 60_000 }) as const;

export const useProfileSummary = (enabled = true) =>
  useQuery({ ...page("summary", () => unwrap(api.GET("/api/profile/summary"))), enabled });
export const useAnalysedReplays = (enabled = true) =>
  useQuery({ ...page("replays", () => unwrap(api.GET("/api/profile/replays"))), enabled });
export const useOverview = () => useQuery(page("overview", () => unwrap(api.GET("/api/profile/overview"))));
export const useAim = () => useQuery(page("aim", () => unwrap(api.GET("/api/profile/aim"))));
export const useTapping = () => useQuery(page("tapping", () => unwrap(api.GET("/api/profile/tapping"))));
export const useSlidersReading = () =>
  useQuery(page("sliders-reading", () => unwrap(api.GET("/api/profile/sliders-reading"))));
export const useTips = () => useQuery(page("tips", () => unwrap(api.GET("/api/profile/tips"))));
export const useSetupTips = () => useQuery(page("setup-tips", () => unwrap(api.GET("/api/profile/setup-tips"))));
/** Which plays the clicks chart counts: a star range (both included) and a time range (``until`` not included). */
export interface ClickFilter {
  stars_min?: number;
  stars_max?: number;
  since?: string;
  until?: string;
}

export const useClicks = (view: "screen" | "movement", filter: ClickFilter = {}) =>
  useQuery({
    ...page(`clicks:${view}`, () => unwrap(api.GET("/api/profile/clicks", { params: { query: { view, ...filter } } }))),
    queryKey: [...keys.profile, `clicks:${view}`, filter],
    placeholderData: keepPreviousData,
  });

/** Which plays the heat map of misses counts: a time range (``until`` not included). */
export interface DayFilter {
  since?: string;
  until?: string;
}

/** Where on the playfield the notes (or slider ends) were missed, as a share of what was there (#199). ``enabled``: false while another map is
 * shown. */
export const useAimHeat = (kind: Schemas["AimHeat"]["kind"], filter: DayFilter = {}, enabled = true) =>
  useQuery({
    ...page(`aim-heat:${kind}`, () => unwrap(api.GET("/api/profile/aim-heat", { params: { query: { kind, ...filter } } }))),
    queryKey: [...keys.profile, `aim-heat:${kind}`, filter],
    enabled,
    placeholderData: keepPreviousData,
  });

/** Which jumps are overaimed and which underaimed, by their movement (#199). */
export const useAimOverUnder = (filter: DayFilter = {}) =>
  useQuery({
    ...page("aim-over-under", () => unwrap(api.GET("/api/profile/aim-over-under", { params: { query: filter } }))),
    queryKey: [...keys.profile, "aim-over-under", filter],
    placeholderData: keepPreviousData,
  });

// ------------------------------------------------------------------ detailed map analysis
/** Uploads files: ``upload`` gives the files the server keeps, or undefined when it failed (``error`` says why). */
export function useUpload() {
  const [error, setError] = useState<string | null>(null);
  const upload = useCallback(async (files: File[]) => {
    setError(null);
    try {
      return await uploadFiles(files);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return undefined;
    }
  }, []);
  return { upload, error, setError };
}

/** ``search``: only the replays whose map's name holds its words, out of all of them (not only the newest). */
export const useCheckReplays = (path: string | null, onlyMap: boolean, search = "") =>
  useQuery({
    queryKey: [...keys.check, "replays", path, onlyMap, search],
    queryFn: () =>
      unwrap(api.GET("/api/check/replays", { params: { query: { path: path ?? undefined, only_map: onlyMap, q: search || undefined } } })),
    placeholderData: keepPreviousData,
  });

/** A replay file (uploaded, or opened elsewhere) as the replay lists show it. */
export async function replayAt(path: string): Promise<Schemas["CheckReplay"] | null> {
  const list = await unwrap(api.GET("/api/check/replays", { params: { query: { path } } }));
  return list.replays.find((r) => r.path === list.selected) ?? null;
}

export const useCheckReport = (path: string | null, online: boolean) =>
  useQuery({
    queryKey: [...keys.check, "report", path, online],
    queryFn: () => unwrap(api.POST("/api/check/report", { body: { path: path as string, online } })),
    enabled: !!path,
    staleTime: Infinity,
  });

/** The replay to watch: the notes as played, the cursor, and the moments it went wrong (#199). */
export const usePlayback = (path: string | null, online: boolean) =>
  useQuery({
    queryKey: [...keys.check, "playback", path, online],
    queryFn: () => unwrap(api.POST("/api/check/playback", { body: { path: path as string, online } })),
    enabled: !!path,
    staleTime: Infinity,
  });

const MUSIC_POLL_MS = 700;

/** The music of a replay's map, downloaded for the replay player when it isn't on this computer (osu!lazer's, #199):
 * the download is started and followed here; true once the music is here. */
export const useMapMusic = (path: string | null, enabled: boolean) =>
  useQuery({
    queryKey: [...keys.check, "music", path],
    queryFn: async () => {
      let job: Job = await unwrap(api.POST("/api/check/music", { body: { path: path as string, online: true } }));
      while (job.status === "running") {
        await new Promise((r) => window.setTimeout(r, MUSIC_POLL_MS));
        job = await unwrap(api.GET("/api/jobs/{job_id}", { params: { path: { job_id: job.id } } }));
      }
      return job.kind === "map_music" && job.status === "succeeded" && !!job.result?.found;
    },
    enabled: enabled && !!path,
    staleTime: Infinity,
    retry: false,
  });

// ------------------------------------------------------------------ skins of the replay player (#199)
export const useSkins = () => useQuery({ queryKey: keys.skins, queryFn: () => unwrap(api.GET("/api/skins")) });
export const useChosenSkin = () =>
  useQuery({ queryKey: [...keys.skins, "chosen"], queryFn: () => unwrap(api.GET("/api/skins/chosen")), staleTime: Infinity });

/** Draw the replays with a skin (imported first when it isn't yet), or with osu! coach's own look (null). */
export function useChooseSkin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ref: string | null) => unwrap(api.PUT("/api/skins/chosen", { body: { ref } })),
    onSuccess: (listing) => {
      qc.setQueryData(keys.skins, listing);
      void qc.invalidateQueries({ queryKey: [...keys.skins, "chosen"] });
    },
  });
}

/** Add an osu! skin file (.osk) and draw the replays with it. */
export function useUploadSkin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File): Promise<Schemas["SkinList"]> => {
      const form = new FormData();
      form.append("file", file, file.name);
      let response: Response;
      try {
        response = await fetch("/api/skins/uploads", { method: "POST", body: form });
      } catch {
        throw new ApiError(0, "offline", "osu! coach isn't running.");
      }
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new ApiError(response.status, body?.code ?? "error", body?.detail ?? "Upload failed.");
      return body as Schemas["SkinList"];
    },
    onSuccess: (listing) => {
      qc.setQueryData(keys.skins, listing);
      void qc.invalidateQueries({ queryKey: [...keys.skins, "chosen"] });
    },
  });
}

// ------------------------------------------------------------------ progress and goals
export const useProgressPlayers = () =>
  useQuery({ queryKey: [...keys.progress, "players"], queryFn: () => unwrap(api.GET("/api/progress/players")) });

type ProgressParams = {
  player?: string;
  period: Schemas["ProgressOut"]["period"];
  since?: string;
  until?: string;
  replays?: Schemas["ProgressOut"]["replays"];
};

export const useProgress = (params: ProgressParams, enabled = true) =>
  useQuery({
    queryKey: [...keys.progress, "periods", params],
    queryFn: () => unwrap(api.GET("/api/progress", { params: { query: params } })),
    enabled,
    placeholderData: keepPreviousData,
  });

export const useProgressPlays = (params: {
  player?: string;
  period: ProgressParams["period"];
  key: string | null;
  replays?: ProgressParams["replays"];
}) =>
  useQuery({
    queryKey: [...keys.progress, "plays", params],
    queryFn: () =>
      unwrap(
        api.GET("/api/progress/plays", {
          params: {
            query: { player: params.player, period: params.period, key: params.key as string, replays: params.replays },
          },
        }),
      ),
    enabled: !!params.key,
  });

export const useGoals = () => useQuery({ queryKey: keys.goals, queryFn: () => unwrap(api.GET("/api/goals")) });

function useGoalsMutation<V>(fn: (v: V) => Promise<Schemas["GoalsOut"]>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: (goals) => qc.setQueryData(keys.goals, goals) });
}

export const useAddGoal = () =>
  useGoalsMutation((goal: Schemas["GoalCreate"]) => unwrap(api.POST("/api/goals", { body: goal })));
export const useAddPlan = () => useGoalsMutation((_: void) => unwrap(api.POST("/api/goals/plan")));
export const useRemoveGoal = () =>
  useGoalsMutation((id: string) => unwrap(api.DELETE("/api/goals/{goal_id}", { params: { path: { goal_id: id } } })));

// ------------------------------------------------------------------ maps
export const useSuggestions = (params: { kappa?: number; min_relevance?: number } = {}) =>
  useQuery({ queryKey: [...keys.maps, "suggestions", params], queryFn: () => unwrap(api.GET("/api/maps/suggestions", { params: { query: params } })), placeholderData: keepPreviousData });

export function useHideMaps() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (md5s: string[] | null) =>
      md5s ? unwrap(api.POST("/api/maps/hidden", { body: { md5s } })) : unwrap(api.DELETE("/api/maps/hidden")),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.maps }),
  });
}

const completedKey = [...keys.playlists, "completed"] as const;
/** The pool maps the player has finished, last finished first: playlists leave them out. */
export const useCompletedMaps = () =>
  useQuery({ queryKey: completedKey, queryFn: () => unwrap(api.GET("/api/maps/completed")), staleTime: 60_000 });

export const usePlaylist = (params: { skill?: string; assessed?: string; ratings?: string; comfort?: number; kappa?: number; min_relevance?: number; exclude_played?: boolean; focus?: string; ar?: string }, enabled = true) =>
  useQuery({
    queryKey: [...keys.playlists, params],
    queryFn: () => unwrap(api.GET("/api/playlists", { params: { query: params } })),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useExportPreview = (body: Schemas["ExportRequest"] | null) =>
  useQuery({
    queryKey: [...keys.exports, "preview", body],
    queryFn: () => unwrap(api.POST("/api/exports/preview", { body: body as Schemas["ExportRequest"] })),
    enabled: !!body && body.maps.length > 0,
  });

export const useMergeStable = () =>
  useMutation({
    mutationFn: (body: Schemas["ExportRequest"]) => unwrap(api.POST("/api/exports/stable-collection", { body })),
  });
