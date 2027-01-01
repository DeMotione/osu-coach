/** Gear next to the devices themselves: asked at start-up when they differ, and whenever the player checks on Gear. The
 * player decides which of the two is right; nothing on a device is ever changed. */
import { useEffect, useState } from "react";

import { api, unwrap, type Schemas } from "../api/client";
import { useSaveSetup, useSetup } from "../api/queries";
import { Alert, ApplyStatus, Button, Checkbox, type Column, DataTable, Dialog } from "../shared";
import type { SetupPatch } from "./SetupForm";

type Check = Schemas["DeviceCheck"];
type Source = Schemas["DeviceSource"];
type Part = Source["part"];
type Difference = Schemas["SettingDifference"];

const readDevices = () => unwrap(api.GET("/api/devices"));

const COLUMNS: Column<Difference>[] = [
  { key: "setting", header: "Setting", strong: true, cell: (d) => d.label },
  { key: "gear", header: "Gear", align: "right", cell: (d) => d.gear ?? "Not set" },
  { key: "device", header: "Device", align: "right", cell: (d) => d.device },
];

/** ``onUse``: the parts to update in Gear, then those to leave as they are (not asked about again until the device
 * changes). It may fail: the window stays and says why. */
function DeviceDialog({ title, sources, onUse, onClose }: {
  title: string;
  sources: Source[];
  onUse: (use: Source[], keep: Part[]) => Promise<unknown>;
  onClose: () => void;
}) {
  const different = sources.filter((s) => s.state === "different");
  const [left, setLeft] = useState<Part[]>([]); // not to be updated
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const use = different.filter((s) => !left.includes(s.part));
  const answer = (update: Source[]) => {
    setBusy(true);
    setError(null);
    onUse(update, different.filter((s) => !update.includes(s)).map((s) => s.part))
      .then(onClose)
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
        setBusy(false);
      });
  };
  return (
    <Dialog
      title={title}
      className="device-check"
      onClose={onClose}
      foot={
        different.length ? (
          <>
            <Button disabled={busy} onClick={() => answer([])}>
              Keep Gear as it is
            </Button>
            <Button variant="primary" disabled={busy || !use.length} onClick={() => answer(use)}>
              Update Gear
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Close</Button>
        )
      }
    >
      {!sources.length && <p>No SayoDevice, tablet area or osu! sensitivity was found on this computer.</p>}
      {sources.map((s) => (
        <section key={s.part} className="device-check__source" aria-label={s.name}>
          {s.state === "different" && different.length > 1 ? (
            <Checkbox checked={!left.includes(s.part)} onChange={(on) => setLeft(on ? left.filter((p) => p !== s.part) : [...left, s.part])}>
              Update Gear from {s.name}
            </Checkbox>
          ) : (
            <h3 className="device-check__name">{s.name}</h3>
          )}
          {s.state === "same" && <ApplyStatus state="good">The same as in Gear.</ApplyStatus>}
          {s.state === "different" && <DataTable label={`${s.name} next to Gear`} rows={s.differences} rowKey={(d) => d.label} columns={COLUMNS} />}
          {s.note && (s.state === "unreadable" ? <Alert tone="warn">{s.note}</Alert> : <p className="muted">{s.note}</p>)}
        </section>
      ))}
      {error && <Alert tone="bad">Gear wasn't updated: {error}</Alert>}
    </Dialog>
  );
}

const keepGear = (parts: Part[]) => (parts.length ? unwrap(api.POST("/api/devices/keep", { body: { parts } })) : Promise.resolve());

const START_AFTER_MS = 1000; // the page, and what closing the setup guide saves, go first

/** Once, when the app starts: asks when a device has other values than Gear. Devices that agree, that aren't there or that
 * can't be read say nothing. */
export function DevicesAtStart() {
  const [asked, setAsked] = useState<Source[]>([]);
  useEffect(() => {
    let gone = false;
    const timer = window.setTimeout(() => {
      readDevices()
        .then((check) => !gone && setAsked(check.sources.filter((s) => s.ask)))
        .catch(() => undefined); // checked again at the next start
    }, START_AFTER_MS);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, []);
  return asked.length ? <AskAtStart sources={asked} onClose={() => setAsked([])} /> : null;
}

function AskAtStart({ sources, onClose }: { sources: Source[]; onClose: () => void }) {
  const setup = useSetup().data;
  const save = useSaveSetup();
  if (!setup) return null;
  const update = async (use: Source[], keep: Part[]) => {
    if (use.length) await save.mutateAsync(Object.assign({}, setup, ...use.map((s) => s.values)) as Schemas["SetupUpdate"]);
    await keepGear(keep);
  };
  return <DeviceDialog title="Your devices don't match Gear" sources={sources} onUse={update} onClose={onClose} />;
}

/** Gear's button: reads the devices now and shows each of them next to Gear. */
export function CheckDevices({ onUse }: { onUse: (part: Part, values: SetupPatch) => void }) {
  const [check, setCheck] = useState<Check | null>(null);
  const [state, setState] = useState<"idle" | "reading" | "failed">("idle");
  const read = () => {
    setState("reading");
    readDevices().then(
      (found) => {
        setCheck(found);
        setState("idle");
      },
      () => setState("failed"),
    );
  };
  return (
    <>
      <Button size="sm" disabled={state === "reading"} onClick={read}>
        {state === "reading" ? "Checking…" : state === "failed" ? "Couldn't check, try again" : "Check my devices"}
      </Button>
      {check && (
        <DeviceDialog
          title="Your devices"
          sources={check.sources}
          onUse={(use, keep) => {
            use.forEach((s) => onUse(s.part, s.values as SetupPatch));
            return keepGear(keep);
          }}
          onClose={() => setCheck(null)}
        />
      )}
    </>
  );
}
