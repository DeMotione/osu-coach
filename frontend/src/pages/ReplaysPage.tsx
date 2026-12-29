/** Replays: which plays should count? Two steps (find the replays, analyse them) and the plays they gave. */
import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";

import { ApiError, api, unwrap, type Schemas } from "../api/client";
import { useJob } from "../api/jobs";
import {
  useAnalysedReplays,
  useForgetFiles,
  useAnalysisStatus,
  useInstalls,
  useLibrary,
  useMeta,
  usePatchSettings,
  useSelection,
  useSettings,
  useUpload,
} from "../api/queries";
import { ModsIcons } from "../components/ModsIcons";
import { PlayedAt, PlayMap } from "../components/PeriodPlays";
import { cx } from "../lib/cx";
import { formatDuration } from "../lib/eta";
import { fmt, int, isoDay, pct } from "../lib/format";
import { foundIn, sameFolder, scannedWhen, sentence } from "../lib/replaysPage";
import {
  Alert, BigAnswer, Button, type Column, DataTable, DateRangePicker, Dropzone, EmptyState, Field, FileButton, FileChips, Hint, IconFileAdd, IconFolder,
  IconFolderAdd, IconX, Input, JobStatus, Meter, Page, SectionHead, Segmented, Select, Skeleton, StepCircle, Switch, Trail,
} from "../shared";

type Settings = Schemas["AppSettings"];
type Latest = Schemas["Latest"];

const FILES = ".osr,.osu";

export default function ReplaysPage() {
  const settings = useSettings();
  return (
    <Page title="Your replays">
      <div className="replays">
        <div className="replays__steps">
          {settings.data ? (
            <>
              <FindStep settings={settings.data} />
              <AnalyseStep settings={settings.data} />
            </>
          ) : settings.error ? (
            <Alert tone="bad">{settings.error.message}</Alert>
          ) : (
            <>
              <Skeleton height={400} />
              <Skeleton height={400} />
            </>
          )}
        </div>
        <AnalysedReplays />
      </div>
    </Page>
  );
}

/** One of the two steps: its number in a hit circle, what it is and the question it asks, and under it its choices.
 * The trail leads on to the next step: down beside this one, or across when the two stand side by side. */
function ReplayStep({ n, title, question, hint, waiting = false, last = false, children }: {
  n: number;
  title: string;
  question: string;
  hint: ReactNode;
  /** it can't be done yet: the step before it comes first */
  waiting?: boolean;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={cx("card replay-step", waiting && "replay-step--waiting")}>
      <div className="replay-step__head">
        <StepCircle>{n}</StepCircle>
        <div className="replay-step__title">
          <h2 className="card__title">
            <span className="visually-hidden">{n} · </span>
            {title}
            <Hint text={hint} />
          </h2>
          <p>{question}</p>
        </div>
        {!last && (
          <>
            <Trail />
            <Trail down />
          </>
        )}
      </div>
      <div className="replay-step__body">{children}</div>
    </section>
  );
}

// ------------------------------------------------------------------ 1 · find replays
/** Where the version played keeps its replays (#189): stable saves an .osr of every play, lazer keeps its replays in
 * its own database and writes .osr files only when exported. */
const FOLDER_HELP: Record<Settings["client"], string> = {
  stable: "osu!stable keeps a replay of every play you finish in <osu!>/Data/r, and exported ones in <osu!>/Replays (osu! is usually in %LOCALAPPDATA%\\osu!).",
  lazer: "osu!lazer's own replays are read from its data folder (usually %APPDATA%\\osu) without any folder here; replays you export from the results screen land in <lazer data>/exports.",
};

const FIND_HINT =
  "Your replays come from your osu! installs, and from the folders and files you add here. Your newest 1,000 replays are read. Added files are kept: a replay added twice counts once. Add the .osu maps too if they aren't on this computer; missing maps are downloaded.";

/** The time now, looked at again every half minute: "scanned just now" doesn't stay true. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function FindStep({ settings }: { settings: Settings }) {
  const installs = useInstalls();
  const library = useLibrary();
  const patch = usePatchSettings();
  const scan = useJob("scan");
  const analysis = useJob("analysis");
  const [folders, setFolders] = useState(() => settings.folders.split("\n").map((f) => f.trim()).filter(Boolean));
  const [adding, setAdding] = useState(false);
  const [uploads, setUploads] = useState<Schemas["UploadedFile"][]>([]);
  const [started, setStarted] = useState<string | null>(null); // the scan this page asked for: only its result is told
  const { upload, error: uploadError } = useUpload();
  const forget = useForgetFiles();
  const now = useNow();
  const filesMode = settings.source_mode === "files";
  const busy = scan.running || analysis.running;
  const scanned = !!library.data?.scanned;
  // files added by hand are kept across scans (#38): the ones the library has, then the ones dropped since
  const kept = library.data?.files ?? [];
  const fresh = uploads.filter((u) => !kept.some((k) => k.id === u.id));
  const added = [...kept, ...fresh];
  // the installs to read: those of the osu! version played (all when none of it is found), less those switched off,
  // both chosen in Settings (#189)
  const all = installs.data ?? [];
  const mine = all.some((i) => i.kind === settings.client) ? all.filter((i) => i.kind === settings.client) : all;
  const read = mine.filter((i) => !settings.skipped_installs.includes(i.root));

  const addFiles = async (files: File[]) => {
    const got = await upload(files);
    if (got) setUploads((u) => [...u.filter((x) => !got.some((a) => a.id === x.id)), ...got]);
  };
  const forgetFiles = () =>
    forget.mutate(undefined, {
      onSuccess: () => {
        setUploads([]);
        if (filesMode) patch.mutate({ source_mode: "library" }); // no files left to read only
      },
    });

  // every replay is read; how many of them to analyse is chosen in the next step (#36)
  const startScan = async () => {
    const job = await scan.run(() =>
      unwrap(api.POST("/api/library/scan", { body: { mode: settings.source_mode, folders, files: uploads.map((u) => u.id) } })),
    );
    if (job) setStarted(job.id);
  };

  const settingsLink = (words: string) => <Link className="replays__link" to="/settings">{words}</Link>;
  const job = scan.job;
  const told = job && (job.status !== "succeeded" || job.id === started) ? job : undefined;

  return (
    <ReplayStep n={1} title="Find replays" question="Where should I look?" hint={FIND_HINT}>
      {scanned && library.data ? (
        <BigAnswer
          value={int(library.data.replays)}
          words={library.data.replays === 1 ? "replay found" : "replays found"}
          note={<>{foundIn(library.data)}{scannedWhen(job?.status === "succeeded" ? job.finished_at : null, now)}. {settingsLink("Change in Settings")}</>}
        />
      ) : !installs.data ? (
        installs.error ? <Alert tone="bad">{installs.error.message}</Alert> : <Skeleton height={56} />
      ) : (
        <p className="replays__text">
          {filesMode
            ? "Only the files you add are read."
            : !all.length
              ? "No osu! installation was found automatically on this computer. Add a folder or replay files."
              : read.length
                ? <>Press scan to look in {read.map((i) => i.label).join(" and ")}. {settingsLink("Change in Settings")}</>
                : <>All your osu! installs are switched off. {settingsLink("Change in Settings")}</>}
        </p>
      )}

      <div className="replays__add">
        <Button aria-expanded={adding} onClick={() => setAdding(!adding)}><IconFolderAdd /> Add folder</Button>
        <FileButton accept={FILES} onFiles={(files) => void addFiles(files)}><IconFileAdd /> Add files</FileButton>
      </div>
      {adding && (
        <AddFolder
          help={FOLDER_HELP[settings.client]}
          onAdd={(folder) => {
            setFolders((f) => (f.some((x) => sameFolder(x, folder)) ? f : [...f, folder]));
            setAdding(false);
          }}
        />
      )}

      {(folders.length > 0 || added.length > 0 || filesMode) && (
        <div className="replays__sources">
          {folders.map((f) => (
            <Source key={f} name={f} remove="Remove this folder" disabled={busy} onRemove={() => setFolders(folders.filter((x) => x !== f))}
              note={!filesMode && !library.data?.sources.some((s) => sameFolder(s, f)) && "Read at the next scan"} />
          ))}
          {added.length > 0 && (
            <Source name="Added files" remove="Remove the added files" disabled={busy || forget.isPending} onRemove={forgetFiles}
              note={`${int(added.length)} ${added.length === 1 ? "file" : "files"}${fresh.length ? `, ${int(fresh.length)} new` : ""}`} />
          )}
          {/* what was just dropped, by name, until it is read */}
          <FileChips files={fresh} />
          {(added.length > 0 || filesMode) && (
            <Switch checked={filesMode} label="Use only the added files"
              onChange={(only) => patch.mutate({ source_mode: only ? "files" : "library" })} />
          )}
        </div>
      )}
      {forget.isError && <Alert tone="bad">{forget.error.message}</Alert>}
      {patch.isError && <Alert tone="bad">{patch.error.message}</Alert>}
      {uploadError && <Alert tone="bad">{uploadError}</Alert>}

      <Dropzone size="plain" accept={FILES} onFiles={(files) => void addFiles(files)} title="Or drop them here" />

      <div className="replays__go">
        <Button className="replays__scan" variant={scanned ? undefined : "primary"} disabled={busy || (filesMode && added.length === 0)} onClick={() => void startScan()}>
          {scan.running ? "Scanning…" : <span><span aria-hidden="true">Press </span><span className="replays__scan-word">Scan</span></span>}
        </Button>
      </div>
      <JobStatus
        job={told}
        error={scan.error}
        onCancel={scan.cancel}
        done={(j) =>
          j.kind === "scan" && j.result ? (
            <>
              <Alert tone="good">Found {int(j.result.replays)} osu!standard replays.</Alert>
              {j.result.warnings.map((w) => <Alert key={w} tone="warn">{w}</Alert>)}
            </>
          ) : null
        }
      />
    </ReplayStep>
  );
}

/** A folder or the files added by hand, and a way to leave them out again. */
function Source({ name, note, remove, disabled, onRemove }: { name: string; note?: ReactNode; remove: string; disabled: boolean; onRemove: () => void }) {
  return (
    <div className="replays__source">
      <span className="replays__source-name">{name}</span>
      {note && <span className="replays__source-note">{note}</span>}
      <Button variant="ghost" icon aria-label={remove} title={remove} disabled={disabled} onClick={onRemove}><IconX /></Button>
    </div>
  );
}

/** A browser can't tell the app where a folder is, so its path is typed or pasted. */
function AddFolder({ help, onAdd }: { help: string; onAdd: (folder: string) => void }) {
  const [path, setPath] = useState("");
  const folder = path.trim().replace(/^"(.*)"$/, "$1"); // Windows' "Copy as path" quotes it
  return (
    <form
      className="replays__folder"
      onSubmit={(e) => {
        e.preventDefault();
        if (folder) onAdd(folder);
      }}
    >
      <Field label="Folder" hint={`Paste the folder's path. It is searched with every folder in it for .osr replays and .osu beatmaps. ${help}`}>
        <Input value={path} spellCheck={false} autoFocus placeholder="D:\osu\old replays" onChange={(e) => setPath(e.target.value)} />
      </Field>
      <Button type="submit" disabled={!folder}>Add</Button>
    </form>
  );
}

// ------------------------------------------------------------------ 2 · analyse
/** The selection's answers when none of the scanned replays can be analysed: their message says why. */
const NO_REPLAYS = ["no_replays", "no_recent_replays", "other_version"];

const ANALYSE_HINT =
  "Player, Played and Replays to read pick the replays before anything is analysed, newest first: fewer are quicker, and closer to how you play now. Last session is your newest replay and the ones before it with less than an hour between plays. Analyse new plays automatically: while osu! coach is open, a replay osu! saves after a play is analysed with these choices, and the pages update by themselves.";

const USE_TEXT: Record<Settings["replay_set"], string> = {
  all: "Every play counts, including fails and retries.",
  best: "Only passed plays, and only your best one for each beatmap and speed mod. Highest score wins, accuracy breaks ties.",
};

function AnalyseStep({ settings }: { settings: Settings }) {
  const meta = useMeta();
  const library = useLibrary();
  const patch = usePatchSettings();
  const scan = useJob("scan");
  const analysis = useJob("analysis");
  const [player, setPlayer] = useState<string | null>(settings.player ?? null);
  const online = settings.download_maps; // Settings → Missing beatmaps
  const busy = scan.running || analysis.running;
  const scanned = !!library.data?.scanned;
  const params = {
    player,
    latest: settings.latest,
    date_range: settings.date_range,
    date_from: settings.date_from,
    date_to: settings.date_to,
  };
  const selection = useSelection(params, scanned && !busy);
  // a failed request keeps the answer before it, e.g. the players of replays deleted since the last scan (#35)
  const sel = selection.isError ? undefined : selection.data;
  // why none of the found replays can be analysed, in the server's words: e.g. they are the other osu! version's (#189)
  const none = selection.error instanceof ApiError && NO_REPLAYS.includes(selection.error.code) ? selection.error.message : null;
  const head = { n: 2, title: "Analyse", question: "Which plays should count?", hint: ANALYSE_HINT, last: true };

  if (!scanned)
    return (
      <ReplayStep {...head} waiting>
        {library.isPending ? <Skeleton height={56} /> : (
          <>
            <p className="replays__first">Scan for replays first</p>
            <p className="replays__text">Then pick the player, the time and how many of the replays to analyse.</p>
          </>
        )}
      </ReplayStep>
    );

  const players = sel?.players ?? library.data?.players ?? [];
  const names = players.map((p) => p.name);
  const opts = [...names, ...(names.length > 1 ? ["*"] : [])];
  const chosen = sel?.player ?? (player && opts.includes(player) ? player : names[0]);
  const count = (name: string) => int(players.find((p) => p.name === name)?.replays ?? 0);
  const from = settings.date_from ?? sel?.date_from;
  const to = settings.date_to ?? sel?.date_to;

  const analyse = () => analysis.run(() => unwrap(api.POST("/api/analysis", { body: { ...params, player: chosen ?? null } })));

  return (
    <ReplayStep {...head}>
      {players.length === 0 ? (
        <Alert tone="warn">{none ?? "No osu!standard replays found there (relax/autopilot/autoplay replays are skipped)."}</Alert>
      ) : (
        <>
          <div className="replays__who">
            <Field label="Player">
              <Select value={chosen ?? ""} onChange={(e) => setPlayer(e.target.value)} disabled={busy}>
                {opts.map((n) => (
                  <option key={n} value={n}>
                    {n === "*" ? "All players" : `${n || "(no name)"}, ${count(n)} replays`}
                  </option>
                ))}
              </Select>
            </Field>
            {!sel?.files_mode && (
              <Field label="Played">
                <Select value={settings.date_range} onChange={(e) => patch.mutate({ date_range: e.target.value as Settings["date_range"] })}>
                  {(meta.data?.date_choices ?? []).map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.key === "custom" ? "Choose dates" : c.label}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
          {!sel?.files_mode && settings.date_range === "custom" && (
            <Field label="Dates">
              <DateRangePicker
                label="Dates"
                value={from && to ? { from, to } : null}
                onChange={(r) => patch.mutate({ date_from: r?.from ?? null, date_to: r?.to ?? null })}
                span={[isoDay(-365), isoDay()]} /* only the last year's replays are analysed */
              />
            </Field>
          )}
          <div className="replays__which">
            {!sel?.files_mode && (
              <div>
                <span className="field__label">Replays to read</span>
                <Segmented
                  label="Replays to read"
                  value={settings.latest}
                  onChange={(latest) => patch.mutate({ latest })}
                  options={(meta.data?.latest_choices ?? [100, 500, 1000]).map((n) => ({ value: n as Latest, label: String(n) }))}
                />
              </div>
            )}
            <div>
              <span className="field__label">Replays to use</span>
              <Segmented
                label="Replays to use"
                value={settings.replay_set}
                onChange={(replay_set) => patch.mutate({ replay_set })}
                options={(["all", "best"] as const).map((value) => ({
                  value,
                  label: <span>{value === "all" ? "All" : "Best"}<span className="visually-hidden"> replays</span></span>,
                }))}
              />
            </div>
          </div>
          <p className="replays__use">{USE_TEXT[settings.replay_set]}</p>
          <Switch checked={settings.auto_analyse} onChange={(v) => patch.mutate({ auto_analyse: v })} label="Analyse new plays automatically" />
          {patch.isError && <Alert tone="bad">{patch.error.message}</Alert>}
          {selection.error && !busy && <Alert tone="bad">{selection.error.message}</Alert>}
          {sel?.empty_range && <Alert tone="warn">No replays in that time range. Choose a longer one.</Alert>}
        </>
      )}
      <div className="replays__go">
        <Button variant="primary" disabled={busy || !sel || sel.replays === 0} onClick={() => void analyse()}>
          Analyse replays
        </Button>
        {sel && sel.replays > 0 && <Estimate sel={sel} online={online} who={chosen === "*" ? "all players" : chosen || "(no name)"} />}
      </div>
      <JobStatus
        job={analysis.job}
        error={analysis.error}
        onCancel={analysis.cancel}
        done={(j) =>
          j.kind === "analysis" && j.result ? (
            <>
              <Alert tone="good">
                Analysed {int(j.result.analysed)} replays
                {j.result.skipped ? ` (${j.result.skipped} skipped)` : ""}
                {j.result.best_replays !== null ? `; ${j.result.best_replays} of them are best replays` : ""}.{" "}
                {j.result.profile_ready && <Link to="/overview">Open the Overview →</Link>}
              </Alert>
              {j.result.warnings.map((w) => <Alert key={w} tone="warn">{w}</Alert>)}
            </>
          ) : null
        }
      />
    </ReplayStep>
  );
}

/** How long the analysis of the chosen replays takes, told before it starts as it can take minutes, and what it does. */
function Estimate({ sel, online, who }: { sel: Schemas["SelectionOut"]; online: boolean; who: string }) {
  const seconds = sel.estimate_seconds + (online ? sel.download_seconds : 0);
  return (
    <p className="replays__estimate">
      <strong>Takes {formatDuration(seconds)}.</strong> {sentence(sel, online, who)}
      {seconds >= 300 && " Fewer replays are quicker."}
    </p>
  );
}

// ------------------------------------------------------------------ analysed replays
type Replay = Schemas["AnalysedReplay"];

const COLUMNS: Column<Replay>[] = [
  { key: "played", header: "Played", cell: (r) => <PlayedAt iso={r.played_at} />, value: (r) => r.played_at },
  { key: "map", header: "Map", cell: (r) => <PlayMap name={r.map} />, value: (r) => r.map },
  {
    key: "mods",
    header: "Mods",
    cell: (r) => (r.mods && r.mods !== "NM" ? <ModsIcons mods={r.mods} /> : <span className="visually-hidden">No mods</span>),
    value: (r) => r.mods,
  },
  { key: "stars", header: "SR", cell: (r) => fmt(r.stars, 2), value: (r) => r.stars, align: "center", title: "Star rating, with the mods of the play." },
  {
    key: "weight",
    header: "Weight",
    title: "How much this play counts in your numbers.",
    align: "center",
    value: (r) => r.weight,
    cell: (r) => (
      <span className="cell-bar">
        <Meter value={r.weight * 100} color="var(--accent)" />
        <span>{Math.round(r.weight * 100)}%</span>
      </span>
    ),
  },
  { key: "acc", header: "Accuracy", cell: (r) => pct(r.accuracy, 2), value: (r) => r.accuracy, align: "right" },
  { key: "combo", header: "Combo", cell: (r) => int(r.combo), value: (r) => r.combo, align: "right" },
  { key: "miss", header: "Misses", cell: (r) => int(r.misses), value: (r) => r.misses, align: "right" },
  { key: "ur", header: "UR", cell: (r) => fmt(r.ur, 0), value: (r) => r.ur, align: "right" },
  {
    key: "check",
    header: "Analysed %",
    cell: (r) => (r.sim_agreement === 1 ? "100%" : pct(r.sim_agreement, 1)),
    value: (r) => r.sim_agreement,
    align: "right",
    title: "How much of the result stored in the replay the analysis gets back (100% = all of it).",
  },
];

function AnalysedReplays() {
  const status = useAnalysisStatus();
  const st = status.data;
  const ready = !!st && st.profile_replays !== null;
  const replays = useAnalysedReplays(ready);
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<string | null>(null);
  const rows = replays.data ?? [];
  const selected = rows.find((r) => r.key === chosen) ?? rows[0]; // the newest until another is chosen
  const open = (to: string) => navigate(`${to}path=${encodeURIComponent(selected.path)}`);
  const error = status.error ?? (ready ? replays.error : null);
  const best = st?.replay_set === "best";
  return (
    <section className="card analysed-replays">
      <SectionHead
        title={<>Analysed replays{rows.length > 0 && <span className="visually-hidden"> ({rows.length})</span>}</>}
        hint={`${best ? "Best replays only: the" : "The"} plays your numbers come from, newest first. Weight is how much a play counts: 100% within ±0.5★ of your level, less the further its difficulty is from it. Pick a play to open it on its own.`}
        actions={rows.length > 0 && (
          <>
            <Button onClick={() => open("/practice?tab=fc&")}>I want to FC this</Button>
            <Button variant="white" onClick={() => open("/check?")}>Detailed map analysis</Button>
          </>
        )}
      />
      {st?.best_empty ? (
        <Alert tone="warn">None of the analysed replays is a passed play, so there are no best replays. Choose All under Replays to use.</Alert>
      ) : rows.length > 0 ? (
        <DataTable label="Analysed replays" rows={rows} columns={COLUMNS} rowKey={(r) => r.key} colgroup
          selected={selected.key} onSelect={(r) => r && setChosen(r.key)} />
      ) : error ? (
        <Alert tone="bad">{error.message}</Alert>
      ) : !st || st.restoring || (ready && replays.isPending) ? (
        <Skeleton height={460} />
      ) : (
        <EmptyState icon={<IconFolder />} title="Your replays will be here.">Find them, then press Analyse replays.</EmptyState>
      )}
      {!!st && st.skipped_total > 0 && (
        <details className="disclosure">
          <summary>{int(st.skipped_total)} {st.skipped_total === 1 ? "replay" : "replays"} skipped</summary>
          <div className="disclosure__body">
            <ul className="list small">
              {st.skipped.map((s, i) => (
                <li key={`${s.file}-${i}`}>
                  <code>{s.file}</code>: {s.reason}
                </li>
              ))}
            </ul>
          </div>
        </details>
      )}
    </section>
  );
}
