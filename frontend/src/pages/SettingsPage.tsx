import { useEffect, useState } from "react";
import { Link } from "react-router";

import { api, unwrap, type Schemas } from "../api/client";
import { useJob, useJobs } from "../api/jobs";
import { useInstalls, useMeta, usePatchSettings, useSettings, useSwitchClient } from "../api/queries";
import { Alert, ApplyStatus, Badge, Button, Card, Checkbox, type Column, DataTable, Dialog, Page, QueryView, Row, Segmented, Switch } from "../shared";

type Settings = Schemas["AppSettings"];
type Engine = Settings["rating_engine"];
type Client = Settings["client"];
type Install = Schemas["InstallOut"];

/** What the last change did, in the line under the page's heading: it stays until the next change. */
type Status = { state: "pending" | "good" | "bad"; text: string } | null;
type Say = (s: Status) => void;

const CLIENT_NAME: Record<Client, string> = { stable: "osu!stable", lazer: "osu!lazer" };
const CLIENT_NOTE: Record<Client, string> = {
  lazer: "The new client. osu! coach reads its replays straight from its data folder.",
  stable: "The classic client. It keeps a replay of every play you finish.",
};

const ENGINE_NOTE: Record<Engine, string> = {
  irt: "The star rating each skill holds up on.",
  comfort: "A score from 0 to 100, on maps of one star rating.",
};

/** An engine's name, "Star Levels (experimental)", with what is in brackets as a yellow label: the words stay as they
 * are (a screen reader and a search find them), the brackets only hidden. */
function engineLabel(label: string) {
  const m = /^(.*) \((.+)\)$/.exec(label);
  if (!m) return label;
  return (
    <>
      {m[1]}{" "}
      <Badge tone="warn">
        <span className="visually-hidden">(</span>
        {m[2]}
        <span className="visually-hidden">)</span>
      </Badge>
    </>
  );
}

/** A panel's line: what it is about, what it says, and a smaller note under it. */
type Fact = [string, string, string?];

/** How an engine works, in as many lines as the osu! version's panel beside it has, so the two stand in line (#210). */
const ABOUT: Record<Engine, Fact[]> = {
  comfort: [
    ["Each skill", "Gets a score from 0 to 100."],
    ["50 means", "What maps at your comfort level ask for. Assumed from ranked maps, not compared with other players."],
    ["Worked out", "From your best play on each map and mod setup."],
    ["\"At least\"", "Stands before a skill your maps haven't pushed yet."],
  ],
  irt: [
    ["Each skill", "Shows the star rating it holds up on: on maps that hard you miss only about 2 in 100 of its notes."],
    ["Range", "Shows how sure that rating is."],
    ["Worked out", "From every note you hit or missed and how hard it was. No comparison with other players."],
    ["Experimental", "The numbers may still change."],
  ],
};

/** The panel under a choice: what it means, line by line. */
function Facts({ title, facts }: { title: string; facts: Fact[] }) {
  return (
    <div className="settings-changes">
      <h3 className="settings-changes__title">{title}</h3>
      <dl>
        {facts.map(([what, how, note]) => (
          <div key={what} className="settings-changes__row">
            <dt>{what}</dt>
            <dd>
              {how}
              {note && <small>{note}</small>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function SettingsPage() {
  const settings = useSettings();
  const [status, say] = useState<Status>(null);
  return (
    <Page title="Settings">
      <Card title="How should the app read your plays?" hint="These settings change every page." className="settings-head">
        <p className="muted">Every change is saved right away.</p>
        {status && <ApplyStatus state={status.state}>{status.text}</ApplyStatus>}
      </Card>
      <QueryView query={settings}>
        {(s) => (
          <>
            <Row>
              <VersionCard settings={s} say={say} />
              <EngineCard settings={s} say={say} />
            </Row>
            <InstallsCard settings={s} say={say} />
            <DevicesCard settings={s} say={say} />
            <Row>
              <DownloadsCard settings={s} say={say} />
              <TournamentCard settings={s} say={say} />
            </Row>
          </>
        )}
      </QueryView>
    </Page>
  );
}

/** The osu! version played (#189): the same choice as the setup guide's first step. Once chosen, every page shows
 * that version's replays and plays only; switching reads the other version's replays in (a scan, and an analysis
 * when something was analysed), which the app shows like any other. The first choice is made at once; switching to
 * the other version is asked first, as it reads and analyses again. */
export function VersionCard({ settings, say }: { settings: Settings; say?: Say }) {
  const switchClient = useSwitchClient();
  const { jobs, start, dismiss } = useJobs();
  const [jobId, setJobId] = useState<string | null>(null);
  const [asking, setAsking] = useState<Client | null>(null); // the version to switch to, asked in a window
  // the switch's job: the other version's replays read again and analysed, under the analysis screen
  const job = jobs.analysis?.kind === "analysis" && jobs.analysis.id === jobId ? jobs.analysis : undefined;
  const running = job?.status === "running";
  const client = settings.client;
  const name = CLIENT_NAME[client];
  const go = (to: Client) =>
    switchClient.mutate(to, {
      onSuccess: (res) => {
        setJobId(res.job?.id ?? null);
        dismiss("scan"); // what the last scan found was the other version's: the Replays page doesn't show it
        if (res.job) void start(Promise.resolve(res.job));
        else say?.({ state: "good", text: `Saved: every page uses ${CLIENT_NAME[to]} now.` });
      },
    });
  const choose = (to: Client) => (settings.client_chosen && to !== client ? setAsking(to) : go(to));
  const done = job?.status === "succeeded" ? job : undefined;
  const analysedNone = done?.result !== null && done?.result !== undefined && !done.result.profile_ready;
  const status = job?.status;
  useEffect(() => {
    if (!say || !status) return;
    if (status === "running") say({ state: "pending", text: `Switching to ${name}…` });
    else if (status === "succeeded") say({ state: "good", text: `Saved: every page uses ${name} now.` });
    else if (status === "failed") say({ state: "bad", text: `Your ${name} replays couldn't be read.` });
  }, [say, status, name]);
  const facts: Fact[] = [
    ["Every page", `Shows your ${name} replays and plays only, your progress too.`],
    ["Scan", `Reads your ${name} installs.`],
    ["Tapping", client === "lazer" ? "Names your keys as lazer records them, left and right." : "Names your keys as stable records them: K1 and K2 on the keyboard, M1 and M2 on the mouse."],
    ["Practice", `The map lists open on ${name} to get their maps into osu!.`, client === "stable" ? "This is an osu!supporter feature." : undefined],
  ];
  return (
    <Card className="settings-choice" title="osu! version" hint="Which osu! you play. The app shows the plays of one version at a time.">
      <Segmented
        label="osu! version"
        look="tiles"
        value={settings.client_chosen ? client : null}
        onChange={choose}
        options={(["lazer", "stable"] as const).map((value) => ({
          value,
          label: CLIENT_NAME[value],
          note: CLIENT_NOTE[value],
          disabled: running || switchClient.isPending,
        }))}
      />
      {settings.client_chosen ? (
        <Facts title="What this changes" facts={facts} />
      ) : (
        <div className="settings-changes">
          <p className="settings-changes__note muted">
            Not chosen yet: the replays of both versions are shown. Your replays and the osu! on this computer suggest {name}:
            choose the one you play to see only its replays.
          </p>
        </div>
      )}
      <div className="settings-choice__more">
        {settings.client_chosen && <p className="muted">Switching reads and analyses the replays of the other version.</p>}
        {running && !say && <ApplyStatus state="pending">{job.message || `Switching to ${name}…`}</ApplyStatus>}
        {done?.result?.warnings.map((w) => (
          <Alert key={w} tone={analysedNone ? "warn" : "info"}>
            {w}
          </Alert>
        ))}
        {job?.status === "failed" && <Alert tone="bad">{job.error ?? `Your ${name} replays couldn't be read.`}</Alert>}
        {switchClient.isError && <Alert tone="bad">{switchClient.error.message}</Alert>}
      </div>
      {asking && (
        <Dialog
          title={`Switch to ${CLIENT_NAME[asking]}?`}
          className="settings-switch"
          onClose={() => setAsking(null)}
          foot={
            <>
              <Button onClick={() => setAsking(null)}>Cancel</Button>
              <Button
                variant="primary"
                onClick={() => {
                  go(asking);
                  setAsking(null);
                }}
              >
                Switch and analyse
              </Button>
            </>
          }
        >
          <p>
            osu! coach reads and analyses your {CLIENT_NAME[asking]} replays, and every page changes to them. You can switch
            back here.
          </p>
        </Dialog>
      )}
    </Card>
  );
}

function EngineCard({ settings, say }: { settings: Settings; say: Say }) {
  const meta = useMeta();
  // the switch saves the engine and recalculates the skills in a job; the app is covered while it runs (#157)
  const switching = useJob("ratings");
  const [asked, setAsked] = useState<Engine | null>(null);
  const engines = meta.data?.rating_engines ?? [];
  const chosen = asked ?? settings.rating_engine;
  const job = switching.job?.kind === "ratings" ? switching.job : undefined;
  const about = ABOUT[chosen];
  const choose = (engine: Engine) => {
    setAsked(engine);
    void switching.run(() => unwrap(api.POST("/api/settings/rating-engine", { body: { rating_engine: engine } })));
  };
  const state = !asked ? null : switching.running ? "running" : job?.status === "succeeded" && job.result?.engine === chosen ? "done" : job?.status === "failed" ? "failed" : null;
  useEffect(() => {
    if (state === "running") say({ state: "pending", text: "Recalculating your skills…" });
    else if (state === "done") say({ state: "good", text: "Applied: every page now uses this engine." });
    else if (state === "failed") say({ state: "bad", text: "Your skills couldn't be recalculated." });
  }, [say, state]);
  return (
    <Card className="settings-choice" title="Skill measurement" hint="How Overview, Practice and Goals rate your skills.">
      <Segmented
        label="Skill measurement"
        look="tiles"
        value={chosen}
        onChange={choose}
        options={[...engines].sort((a, b) => Number(b.key === "irt") - Number(a.key === "irt")) /* Star Levels first */.map((c) => ({
          value: c.key as Engine,
          label: engineLabel(c.label),
          name: c.label,
          note: ENGINE_NOTE[c.key as Engine],
          disabled: switching.running,
        }))}
      />
      {about && <Facts title="How it works" facts={about} />}
      <div className="settings-choice__more">
        {job?.status === "failed" && <Alert tone="bad">{job.error ?? "The skills couldn't be recalculated."}</Alert>}
        {switching.error && <Alert tone="bad">{switching.error.message}</Alert>}
      </div>
    </Card>
  );
}

/** Whose replays a scan reads: the osu! installs found on this computer, each one of the version played on or off;
 * those of the other version are listed, not read. */
function InstallsCard({ settings, say }: { settings: Settings; say: Say }) {
  const installs = useInstalls();
  const patch = usePatchSettings();
  const skipped = new Set(settings.skipped_installs);
  const all = installs.data ?? [];
  // the installs of the version played; all of them when none of it is on this computer (#189)
  const found = all.some((i) => i.kind === settings.client) ? all.filter((i) => i.kind === settings.client) : all;
  const toggle = (inst: Install, on: boolean) => {
    const next = new Set(skipped);
    if (on) next.delete(inst.root);
    else next.add(inst.root);
    patch.mutate(
      { skipped_installs: [...next] },
      { onSuccess: () => say({ state: "good", text: `Saved: a scan ${on ? "reads" : "leaves out"} ${CLIENT_NAME[inst.kind]} from now on.` }) },
    );
  };
  const columns: Column<Install>[] = [
    {
      key: "install",
      header: "Install",
      strong: true,
      cell: (i) =>
        found.includes(i) ? (
          <Checkbox checked={!skipped.has(i.root)} onChange={(on) => toggle(i, on)}>
            {CLIENT_NAME[i.kind]}
          </Checkbox>
        ) : (
          <span className="settings-installs__off">{CLIENT_NAME[i.kind]}</span>
        ),
    },
    { key: "folder", header: "Folder", cell: (i) => <span className="settings-installs__folder">{i.root}</span>, wrap: true },
    {
      key: "read",
      header: "Read by a scan",
      align: "right",
      cell: (i) =>
        !found.includes(i) ? (
          <span className="muted">No, you play {CLIENT_NAME[settings.client]}</span>
        ) : skipped.has(i.root) ? (
          <span className="muted">No</span>
        ) : (
          <span className="settings-installs__yes">Yes</span>
        ),
    },
  ];
  return (
    <Card title="osu! installs" hint="The folders a scan reads your replays from.">
      {installs.isPending ? (
        <p className="muted small">Looking for osu! on this computer…</p>
      ) : all.length > 0 ? (
        <DataTable label="osu! installs" rows={all} rowKey={(i) => i.root} columns={columns} />
      ) : (
        <p className="muted">No osu! installation was found automatically on this computer. Add a folder or replay files on the Replays page.</p>
      )}
      <p className="muted">
        A change counts from the next scan. <Link to="/replays">Go to Replays</Link>
      </p>
      {patch.isError && <Alert tone="bad">{patch.error.message}</Alert>}
    </Card>
  );
}

/** Whether Gear is compared with the devices themselves each time the app starts. */
function DevicesCard({ settings, say }: { settings: Settings; say: Say }) {
  const patch = usePatchSettings();
  return (
    <Card title="Your devices" hint="Your SayoDevice, your tablet area and your osu! sensitivity, next to what Gear says.">
      <Switch
        checked={settings.auto_devices}
        onChange={(auto_devices) =>
          patch.mutate(
            { auto_devices },
            { onSuccess: () => say({ state: "good", text: `Saved: your devices are ${auto_devices ? "" : "not "}checked when osu! coach starts.` }) },
          )
        }
        label="Turn on auto device setting detection"
      />
      <p className="muted">
        {settings.auto_devices
          ? "When osu! coach starts, it compares Gear with your devices and asks you if something differs. It never changes a device."
          : "Off: your devices are only checked when you press Check my devices on Gear."}
      </p>
      {patch.isError && <Alert tone="bad">{patch.error.message}</Alert>}
    </Card>
  );
}

/** Whether a replay whose map isn't on this computer gets the map from the internet. */
function DownloadsCard({ settings, say }: { settings: Settings; say: Say }) {
  const patch = usePatchSettings();
  return (
    <Card className="settings-pair" title="Missing beatmaps" hint="A replay can only be analysed together with its map.">
      <Switch
        checked={settings.download_maps}
        onChange={(download_maps) =>
          patch.mutate(
            { download_maps },
            { onSuccess: () => say({ state: "good", text: `Saved: missing beatmaps are ${download_maps ? "" : "not "}downloaded.` }) },
          )
        }
        label="Download beatmaps that aren't on this computer"
      />
      <p className="muted">
        {settings.download_maps
          ? "Used when you analyse replays, and by Detailed Map Analysis and Practice."
          : "Off: a replay whose map isn't on this computer can't be analysed."}
      </p>
      {patch.isError && <Alert tone="bad">{patch.error.message}</Alert>}
    </Card>
  );
}

function TournamentCard({ settings, say }: { settings: Settings; say: Say }) {
  const patch = usePatchSettings();
  return (
    <Card className="settings-pair" title="Tournament Settings">
      <Switch
        checked={settings.tournament_settings}
        onChange={(tournament_settings) =>
          patch.mutate(
            { tournament_settings },
            {
              onSuccess: () =>
                say({
                  state: "good",
                  text: `Saved: Map Pool Practice is ${tournament_settings ? "shown" : "hidden"} in Improve.`,
                }),
            },
          )
        }
        label="Tournament Settings"
      />
      <p className="muted">Show Map Pool Practice in the Improve section.</p>
      {patch.isError && <Alert tone="bad">{patch.error.message}</Alert>}
    </Card>
  );
}
