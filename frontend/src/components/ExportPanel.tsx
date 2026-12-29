import { useMemo, useState } from "react";

import { api, downloadFile, unwrap, type Schemas } from "../api/client";
import { useJob } from "../api/jobs";
import { useExportPreview, useMergeStable, useMeta } from "../api/queries";
import { Alert, Button, Field, IconChevronRight, IconDownload, Input, JobStatus, Section, SectionHead, Tabs } from "../shared";

type MapRow = Schemas["MapRow"];
type Client = "lazer" | "stable";

const HOW: Record<Client, string> = {
  lazer: "osu! coach downloads the maps you do not have and hands them to lazer. Lazer opens if it is closed, and nothing stays in your Downloads.",
  stable: "osu! coach downloads the maps you do not have and adds them to osu!stable.",
};

/** Get the maps on screen into osu!: straight into lazer, or into osu!stable's folder and collections. Without maps:
 * where they will be sent from. */
export function ExportPanel({ maps, name, preferred, title, sub }: {
  maps: MapRow[];
  name: string;
  preferred: Client;
  title: string;
  sub: string;
}) {
  const body = useMemo<Schemas["ExportRequest"]>(
    () => ({ name, maps: maps.map((m) => ({ md5: m.md5, beatmapset_id: m.beatmapset_id })) }),
    [name, maps],
  );
  // opens on the osu! version played (Settings → osu! version), and follows it when it changes (#189)
  const [tab, setTab] = useState<Client>(preferred);
  const [shownFor, setShownFor] = useState<Client>(preferred);
  if (shownFor !== preferred) {
    setShownFor(preferred);
    setTab(preferred);
  }
  const preview = useExportPreview(maps.length ? body : null);
  return (
    <section className="card export">
      <SectionHead
        title={title}
        hint={sub}
        actions={<Tabs tabs={[{ value: "lazer", label: "osu!lazer" }, { value: "stable", label: "osu!stable" }]} value={tab} onChange={setTab} />}
      />
      <div className="card__body">
        <p className="export__how">{HOW[tab]}</p>
        {!maps.length ? (
          <p className="export__how">Find your maps first, then send them from here.</p>
        ) : tab === "lazer" ? (
          <ToLazer body={body} preview={preview.data} />
        ) : (
          <ToStable
            body={body}
            preview={preview.data}
            setIds={[...new Set(maps.map((m) => m.beatmapset_id).filter((s) => s > 0))]}
            unknownSets={maps.filter((m) => m.beatmapset_id <= 0).length}
          />
        )}
      </div>
    </section>
  );
}

function ToLazer({ body, preview }: {
  body: Schemas["ExportRequest"];
  preview?: Schemas["ExportPreview"];
}) {
  const meta = useMeta();
  const send = useJob("lazer_send");
  const found = meta.data?.lazer_found ?? false;
  const maps = `${body.maps.length} ${body.maps.length === 1 ? "map" : "maps"}.`;
  const count = preview &&
    (preview.lazer_approximate
      ? `Up to ${preview.lazer_sets} of ${preview.total_sets} beatmap sets will be downloaded, those you have are skipped.`
      : `${preview.lazer_sets} of ${preview.total_sets} beatmap sets will be downloaded.`);
  // one step: the button does it all (#168); each map opens in lazer from its button in the list
  return (
    <>
      <div className="export__send">
        <Button
          variant="primary"
          disabled={!found || send.running}
          onClick={() => void send.run(() => unwrap(api.POST("/api/exports/lazer-send", { body })))}
        >
          <IconDownload /> Send the maps to lazer
        </Button>
        <span>{maps} {count}</span>
      </div>
      {meta.data && !found && (
        <Alert tone="warn">
          osu!lazer wasn't found on this computer. Use each map's link, or send the maps to osu!stable.
        </Alert>
      )}
      <JobStatus
        job={send.job}
        error={send.error}
        onCancel={send.cancel}
        cancelled="Cancelled. The maps lazer already took stay in lazer."
        done={(j) =>
          j.kind === "lazer_send" && j.result ? (
            <Alert tone={j.result.not_imported?.length || j.result.failed?.length ? "warn" : "good"}>
              {(j.result.maps?.length ?? 0) === 0
                ? "lazer already has every map."
                : `lazer imported ${j.result.imported?.length ?? 0} of ${j.result.maps?.length ?? 0} map set(s).`}
              {(j.result.not_imported?.length ?? 0) > 0 &&
                ` It hadn't taken set(s) ${j.result.not_imported?.join(", ")} yet: check lazer's notifications.`}
              {(j.result.failed?.length ?? 0) > 0 &&
                ` Couldn't download set(s) ${j.result.failed?.join(", ")}: use their maps' links.`}
              {(j.result.not_found ?? 0) > 0 &&
                ` ${j.result.not_found} map(s) you don't have weren't found online: you need to get them yourself.`}
            </Alert>
          ) : null
        }
      />
    </>
  );
}

function ToStable({ body, preview, setIds, unknownSets }: {
  body: Schemas["ExportRequest"];
  preview?: Schemas["ExportPreview"];
  setIds: number[];
  unknownSets: number;
}) {
  const merge = useMergeStable();
  const osz = useJob("osz_download");
  const [folder, setFolder] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const dest = folder ?? preview?.osz_folder ?? "";
  const maps = body.maps.length;
  return (
    <>
      <div className="export__send">
        <Button
          variant="primary"
          disabled={osz.running || !dest.trim() || !setIds.length}
          onClick={() =>
            void osz.run(() => unwrap(api.POST("/api/exports/osz", { body: { folder: dest.trim(), set_ids: setIds } })))
          }
        >
          <IconDownload /> Send {maps} {maps === 1 ? "map" : "maps"} to stable
        </Button>
        {preview && <span>{setIds.length} of {preview.total_sets} beatmap sets will be downloaded.</span>}
      </div>
      {unknownSets > 0 && (
        <p className="export__note">
          {unknownSets} map(s) have no known beatmap set, so they can't be downloaded here (sending them to lazer looks them up).
          They're still in the collection.
        </p>
      )}
      <JobStatus
        job={osz.job}
        error={osz.error}
        onCancel={osz.cancel}
        cancelled="Cancelled. The maps downloaded so far stay in the folder."
        done={(j) =>
          j.kind === "osz_download" && j.result ? (
            <Alert tone={j.result.failed.length ? "warn" : "good"}>
              Downloaded {j.result.downloaded}/{j.result.downloaded + j.result.failed.length} beatmap sets to{" "}
              <code>{j.result.folder}</code>.{j.result.failed.length > 0 && ` Failed: ${j.result.failed.join(", ")}.`}
            </Alert>
          ) : null
        }
      />
      <details className="more">
        <summary><IconChevronRight /> Folder and collection</summary>
        <div className="split">
          <Section title="The folder">
            <Field label="Download the maps to" help="osu!stable picks the maps up from its Songs folder on the next start, or when you press F5 in song select.">
              <Input value={dest} onChange={(e) => setFolder(e.target.value)} spellCheck={false} />
            </Field>
          </Section>
          <Section title="The collection">
            <p className="export__note">
              Adds <code>{body.name}</code> to your osu!stable collections. Close osu! first. Your old collection.db is backed up.
              Or save it as a file, for example for Collection Manager.
            </p>
            <div className="export__send">
              <Button
                disabled={!preview?.stable_available || merge.isPending}
                title={preview && !preview.stable_available ? "No osu!stable install was found on this computer." : undefined}
                onClick={() => merge.mutate(body)}
              >
                Add to my collections
              </Button>
              <Button
                onClick={() => {
                  setSaveError(null);
                  downloadFile("/api/exports/collection-db", body, "collection.db").catch((e: Error) => setSaveError(e.message));
                }}
              >
                <IconDownload /> collection.db
              </Button>
            </div>
            {merge.isSuccess && (
              <Alert tone="good">
                Added “{body.name}” to <code>{merge.data.path}</code> (backup: {merge.data.backup ?? "none needed"}).
              </Alert>
            )}
            {merge.isError && <Alert tone="bad">{merge.error.message}</Alert>}
            {saveError && <Alert tone="bad">{saveError}</Alert>}
          </Section>
        </div>
      </details>
    </>
  );
}
