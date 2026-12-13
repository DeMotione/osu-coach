import { useState } from "react";
import { Link } from "react-router";

import { api, unwrap, type Schemas } from "../api/client";
import { useJob, useJobs } from "../api/jobs";
import { useInstalls, useMeta, usePatchSettings, useSettings, useSwitchClient } from "../api/queries";
import { IconCheck } from "../components/icons";
import { QueryView } from "../components/states";
import { Alert, Card, Field, Page, Row, Segmented, Switch } from "../components/ui";

type Settings = Schemas["AppSettings"];
type Engine = Settings["rating_engine"];

const ABOUT: Record<Engine, { what: string; how: string }> = {
  comfort: {
    what: "Each skill gets a score from 0 to 100. 50 = what maps at your comfort level ask for (assumed from ranked maps, not compared with other players).",
    how: "Uses your best play on each map and mod setup. A skill your maps haven't pushed yet shows as \"at least\".",
  },
  irt: {
    what: "Each skill as the map star rating it holds up on: on maps that hard you'd miss only about 2 in 100 of its notes. Comes with a range for how sure it is. No comparison with other players.",
    how: "Worked out from every note you hit or missed and how hard it was. Experimental: the numbers may still change.",
  },
};

export default function SettingsPage() {
  const settings = useSettings();
  return (
    <Page title="Settings">
      <QueryView query={settings}>
        {(s) => (
          <>
            <VersionCard settings={s} />
            <EngineCard settings={s} />
            <Row>
              <InstallsCard settings={s} />
              <DownloadsCard settings={s} />
            </Row>
          </>
        )}
      </QueryView>
    </Page>
  );
}

type Client = Settings["client"];
const CLIENT_NAME: Record<Client, string> = { stable: "osu!stable", lazer: "osu!lazer" };

/** The osu! version played (#189): the same choice as the setup guide's first step. Once chosen, every page shows
 * that version's replays and plays only; switching reads the other version's replays in (a scan, and an analysis
 * when something was analysed), which the app shows like any other. */
export function VersionCard({ settings }: { settings: Settings }) {
  const switchClient = useSwitchClient();
  const { jobs, start, dismiss } = useJobs();
  const [jobId, setJobId] = useState<string | null>(null);
  // the switch's job: the other version's replays read again and analysed, under the analysis screen
  const job = jobs.analysis?.kind === "analysis" && jobs.analysis.id === jobId ? jobs.analysis : undefined;
  const running = job?.status === "running";
  const name = CLIENT_NAME[settings.client];
  const choose = (client: Client) =>
    switchClient.mutate(client, {
      onSuccess: (res) => {
        setJobId(res.job?.id ?? null);
        dismiss("scan"); // what the last scan found was the other version's: the Replays page doesn't show it
        if (res.job) void start(Promise.resolve(res.job));
      },
    });
  const done = job?.status === "succeeded" ? job : undefined;
  const analysedNone = done?.result !== null && done?.result !== undefined && !done.result.profile_ready;
  return (
    <Card title="osu! version" hint="The osu! you play. The setup guide asked for it first; change it here any time.">
      <div className="stack" style={{ gap: 12 }}>
        <Field label="I play">
          <Segmented
            label="osu! version"
            block
            value={settings.client_chosen ? settings.client : null}
            onChange={choose}
            options={(["stable", "lazer"] as const).map((value) => ({
              value,
              label: CLIENT_NAME[value],
              disabled: running || switchClient.isPending,
            }))}
          />
        </Field>
        {settings.client_chosen ? (
          <p className="muted">
            Every page shows your {name} replays and plays only, your progress too. A scan reads your {name} installs, the
            Tapping page names your keys as{" "}
            {settings.client === "lazer" ? "lazer records them (left / right)" : "stable records them (keyboard keys K1 / K2, mouse buttons M1 / M2)"}, and
            the map lists open on {name} to get their maps into osu!. Switching reads and analyses the other version's replays.
          </p>
        ) : (
          <p className="muted">
            Not chosen yet: the replays of both versions are shown. Your replays and the osu! on this computer suggest {name}:
            choose the one you play to see only its replays.
          </p>
        )}
        {running && (
          <p className="apply-status" role="status">
            <span className="spinner" aria-hidden="true" />
            {job.message || `Switching to ${name}…`}
          </p>
        )}
        {done && !analysedNone && (
          <p className="apply-status apply-status--good" role="status">
            <IconCheck />
            Applied: every page now shows your {name} plays.
          </p>
        )}
        {done?.result?.warnings.map((w) => (
          <Alert key={w} tone={analysedNone ? "warn" : "info"}>
            {w}
          </Alert>
        ))}
        {job?.status === "failed" && <Alert tone="bad">{job.error ?? `Your ${name} replays couldn't be read.`}</Alert>}
        {switchClient.isError && <Alert tone="bad">{switchClient.error.message}</Alert>}
      </div>
    </Card>
  );
}

function EngineCard({ settings }: { settings: Settings }) {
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
  return (
    <Card title="Skill measurement" hint="How your skills are measured. Every page that shows skills follows this choice.">
      <div className="stack" style={{ gap: 12 }}>
        <Field label="Measure skills with">
          <Segmented
            label="Skill measurement"
            block
            value={chosen}
            onChange={choose}
            options={engines.map((c) => ({ value: c.key as Engine, label: c.label, disabled: switching.running }))}
          />
        </Field>
        {about && (
          <p className="muted">
            {about.what} {about.how}
          </p>
        )}
        {switching.running && (
          <p className="apply-status" role="status">
            <span className="spinner" aria-hidden="true" />
            Recalculating your skills…
          </p>
        )}
        {asked !== null && job?.status === "succeeded" && job.result?.engine === chosen && (
          <p className="apply-status apply-status--good" role="status">
            <IconCheck />
            Applied: every page now uses this engine.
          </p>
        )}
        {job?.status === "failed" && <Alert tone="bad">{job.error ?? "The skills couldn't be recalculated."}</Alert>}
        {switching.error && <Alert tone="bad">{switching.error.message}</Alert>}
      </div>
    </Card>
  );
}

/** Whose replays a scan reads: the osu! installs found on this computer, each one on or off. */
function InstallsCard({ settings }: { settings: Settings }) {
  const installs = useInstalls();
  const patch = usePatchSettings();
  const skipped = new Set(settings.skipped_installs);
  const all = installs.data ?? [];
  // the installs of the version played; all of them when none of it is on this computer (#189)
  const found = all.some((i) => i.kind === settings.client) ? all.filter((i) => i.kind === settings.client) : all;
  const other = all.filter((i) => !found.includes(i));
  return (
    <Card title="osu! installs" hint="The osu! on this computer whose replays a scan reads: those of the osu! version you play. Extra folders and replay files are added on the Replays page.">
      {installs.isPending ? (
        <p className="muted small">Looking for osu! on this computer…</p>
      ) : found.length > 0 ? (
        <div className="stack" style={{ gap: 8 }}>
          {found.map((inst) => (
            <label key={inst.root} className="check">
              <input
                type="checkbox"
                checked={!skipped.has(inst.root)}
                onChange={(e) => {
                  const next = new Set(skipped);
                  if (e.target.checked) next.delete(inst.root);
                  else next.add(inst.root);
                  patch.mutate({ skipped_installs: [...next] });
                }}
              />
              <span className="check__text">{inst.label}</span>
            </label>
          ))}
        </div>
      ) : (
        <p className="muted small">No osu! installation was found automatically on this computer. Add a folder or replay files on the Replays page.</p>
      )}
      {other.length > 0 && (
        <p className="small muted">
          Not read, as you play {CLIENT_NAME[settings.client]}: {other.map((i) => i.label).join(", ")}. Switch the osu!
          version above to read {other.length === 1 ? "it" : "them"}.
        </p>
      )}
      <p className="small muted">
        A change counts from the next scan: <Link to="/replays">Replays</Link> → Scan.
      </p>
      {patch.isError && <Alert tone="bad">{patch.error.message}</Alert>}
    </Card>
  );
}

/** Whether a replay whose map isn't on this computer gets the map from the internet. */
function DownloadsCard({ settings }: { settings: Settings }) {
  const patch = usePatchSettings();
  return (
    <Card title="Missing beatmaps" hint="A replay is analysed with its map's .osu file.">
      <Switch
        checked={settings.download_maps}
        onChange={(download_maps) => patch.mutate({ download_maps })}
        label="Download beatmaps that aren't on this computer"
        hint="Looks the map up by its MD5 on osu.direct and downloads the .osu from osu.ppy.sh (checked against the replay)."
      />
      <p className="small muted">
        For analysing your replays, Detailed Map Analysis and Play Goals. Off: a replay whose map isn't on this computer
        can't be analysed.
      </p>
      {patch.isError && <Alert tone="bad">{patch.error.message}</Alert>}
    </Card>
  );
}
