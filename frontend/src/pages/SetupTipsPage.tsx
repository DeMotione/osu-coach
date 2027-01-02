import type { UseQueryResult } from "@tanstack/react-query";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import type { Schemas } from "../api/client";
import { useSaveSetup, useSetup, useSetupTips } from "../api/queries";
import { AimSpace } from "../components/AimSpace";
import { FindArea } from "../components/AreaFinder";
import { CheckDevices } from "../components/DeviceCheck";
import { KeyDepth } from "../components/KeyDepth";
import { AimDetails, ClientField, KeyDetails, KeyNote, setupToSave, type Setup, type SetupPatch } from "../components/SetupForm";
import { keyDepth, keyProblems } from "../lib/keyDepth";
import { mouseSpace, size } from "../lib/tablet";
import { cx } from "../lib/cx";
import { ApplyStatus, BigAnswer, type Column, DataTable, IconCheck, IconWarn, Numbers, Page, QueryView, SectionHead, Segmented, Skeleton, Stat } from "../shared";

type Advice = Schemas["SetupAdvice"];
type Tips = UseQueryResult<Schemas["SetupTipsPage"]>;

/** Gear: whether the setup fits and what to change in it, then what the player plays with (their aim device, their
 * keys), always open and saved as it is changed, so every page (the tablet beside a replay, the tips) follows it. */
export default function SetupTipsPage() {
  const tips = useSetupTips();
  const setup = useSetup();
  return (
    <Page title="Gear">
      {setup.data ? <GearPage saved={setup.data} tips={tips} /> : <QueryView query={setup}>{() => null}</QueryView>}
    </Page>
  );
}

const SAVE_AFTER_MS = 600; // a pause in typing: saved

type Part = "aim" | "keys";

/** The setup as it is typed, saved a moment after each change (and when leaving the page); ``status``: how that went,
 * for the part of the page changed last. */
function useGear(saved: Setup) {
  const [s, setS] = useState<Setup>(saved);
  const [part, setPart] = useState<Part | null>(null);
  const [waiting, setWaiting] = useState(false);
  const { mutate, isPending, isError, error } = useSaveSetup();
  const send = useRef(mutate);
  useEffect(() => {
    send.current = mutate;
  }, [mutate]);
  const current = useRef(saved);
  const pending = useRef<Setup | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const kept = useRef(saved); // as the server has it
  const sent = useRef(JSON.stringify(setupToSave(saved, saved)));

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const next = pending.current;
    pending.current = null;
    setWaiting(false);
    if (!next) return;
    const body = setupToSave(next, kept.current);
    // only key settings that can't work together were changed: nothing to save
    if (keyProblems(next).length && JSON.stringify(body) === sent.current) return;
    kept.current = { ...kept.current, ...body };
    sent.current = JSON.stringify(body);
    send.current(body);
  }, []);
  // leaving the page saves what is still waiting
  useEffect(() => flush, [flush]);
  // the setup changed elsewhere (the setup guide): shown here, unless a change made here is on its way
  useEffect(() => {
    const json = JSON.stringify(setupToSave(saved, saved));
    if (json === sent.current || pending.current) return;
    sent.current = json;
    kept.current = saved;
    current.current = saved;
    setS(saved);
  }, [saved]);

  const change = useCallback(
    (where: Part, patch: SetupPatch) => {
      const next = { ...current.current, ...patch };
      current.current = next;
      pending.current = next;
      setS(next);
      setPart(where);
      setWaiting(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, SAVE_AFTER_MS);
    },
    [flush],
  );
  const status = (where: Part) =>
    where === "keys" && keyProblems(s).length ? (
      <ApplyStatus state="bad">Your keys are saved once these settings fit together.</ApplyStatus>
    ) : part !== where ? (
      <ApplyStatus>Saved as you change it.</ApplyStatus>
    ) : isError ? (
      <ApplyStatus state="bad">Not saved: {error?.message}</ApplyStatus>
    ) : isPending || waiting ? (
      <ApplyStatus state="pending">Saving…</ApplyStatus>
    ) : (
      <ApplyStatus state="good">Saved: every page uses it now.</ApplyStatus>
    );

  return { setup: s, change, status };
}

function GearPage({ saved, tips }: { saved: Setup; tips: Tips }) {
  const { setup: s, change, status } = useGear(saved);
  const aim = (patch: SetupPatch) => change("aim", patch);
  const keys = (patch: SetupPatch) => change("keys", patch);
  return (
    <div className="gear">
      <section className="card gear__answer">
        <SectionHead
          title="Is your setup right?"
          hint="What your replays say about your tablet or mouse, your keys and your offset."
          actions={<CheckDevices onUse={(part, values) => change(part === "keys" ? "keys" : "aim", values)} />}
        />
        <div className="gear__verdict">
          {tips.data ? <Answer advice={tips.data.advice} /> : tips.isPending ? <Skeleton height={102} /> : <BigAnswer value="Not known yet" note="Your setup is checked against your replays." />}
          <SetupNumbers setup={s} />
        </div>
      </section>
      <section className="card gear__tips">
        <SectionHead title="Setup tips" hint="Checked against your replays each time you analyse them." />
        {tips.isPending && !tips.data ? (
          <div className="later">
            <Skeleton height={300} />
          </div>
        ) : (
          <QueryView query={tips}>{(page) => <TipsTable advice={page.advice} />}</QueryView>
        )}
      </section>
      <section className="card gear__half">
        <SectionHead
          title="Aim"
          hint="What you aim with. Your tips and the Aim page use these values."
          actions={
            <>
              {s.device === "tablet" && <FindArea setup={s} onChange={aim} />}
              <Segmented label="Aim with" size="sm" value={s.device} onChange={(v) => aim({ device: v })} options={[{ value: "tablet", label: "Tablet" }, { value: "mouse", label: "Mouse" }]} />
            </>
          }
        />
        <AimSpace setup={s} />
        <div className="gear__fields">
          <AimDetails key={s.device} value={s} onChange={aim} />
          {status("aim")}
        </div>
      </section>
      <section className="card gear__half">
        <SectionHead
          title="Tapping"
          hint="Your keys and your osu! client. Your tips and the Tapping page use these values."
          actions={<Segmented label="Keys" size="sm" value={s.keyboard} onChange={(v) => keys({ keyboard: v })} options={KEYBOARDS} />}
        />
        <KeyDepth setup={s} />
        <p className="gear__note">{keyDepth(s)?.note ?? (s.keyboard === "rapid_trigger" ? "Leave empty what you don't know." : "")}</p>
        <div className="gear__fields">
          <KeyDetails value={s} onChange={keys} />
          <ClientField value={s} onChange={keys} />
          <KeyNote value={s} />
          {status("keys")}
        </div>
      </section>
    </div>
  );
}

const KEYBOARDS: { value: Setup["keyboard"]; label: string }[] = [
  { value: "standard", label: "Keyboard" },
  { value: "rapid_trigger", label: "Rapid trigger" },
  { value: "sayo", label: "SayoDevice" },
];

/** "5 of 5 settings fit you", and what is left to do. */
function Answer({ advice }: { advice: Advice[] }) {
  const count = (verdict: Advice["verdict"]) => advice.filter((a) => a.verdict === verdict).length;
  const changes = count("change");
  const left = [
    changes > 0 && `${changes} ${changes === 1 ? "change" : "changes"} to try.`,
    count("unknown") > 0 && "Play a few maps to check the rest.",
  ].filter(Boolean).join(" ");
  if (!advice.length) return <BigAnswer value="Not known yet" note="Play a few maps to check your setup." />;
  return <BigAnswer value={`${count("keep")} of ${advice.length}`} words="settings fit you" note={left || "Nothing to change."} />;
}

/** What the player plays with, in a line. */
function SetupNumbers({ setup: s }: { setup: Setup }) {
  const space = s.device === "mouse" ? mouseSpace(s) : s.area_w_mm && s.area_h_mm ? { w: s.area_w_mm, h: s.area_h_mm } : null;
  const mm = space && (s.device === "mouse" && space.w >= 10 ? size(Math.round(space.w), Math.round(space.h)) : size(space.w, space.h));
  return (
    <Numbers>
      <Stat label={s.device === "mouse" ? "Mouse space" : "Tablet area"} value={mm ? `${mm} mm` : "Not set"} />
      <Stat label="Keys" value={KEYBOARDS.find((k) => k.value === s.keyboard)?.label} />
      <Stat label="osu! client" value={s.client} />
    </Numbers>
  );
}

const RESULT = { change: 0, unknown: 1, keep: 2 };
const COLUMNS: Column<Advice>[] = [
  { key: "setting", header: "Setting", cell: (a) => <span className="gear-tip__setting">{a.title}</span>, value: (a) => a.title },
  {
    key: "why",
    header: "What your replays show",
    wrap: true,
    cell: (a) => (
      <>
        {a.why}
        {a.where && <span className="gear-tip__where">{a.where}</span>}
      </>
    ),
    value: (a) => a.why,
  },
  { key: "result", header: "Result", align: "right", cell: (a) => <Result advice={a} />, value: (a) => RESULT[a.verdict] },
];

/** Every setting that was checked: it fits, what to change it to, or that there are too few plays to tell. */
function TipsTable({ advice }: { advice: Advice[] }) {
  return (
    <div className={cx("gear-tips", advice.some((a) => a.changes.length) && "gear-tips--changes")}>
      <DataTable label="Setup tips" rows={advice} columns={COLUMNS} rowKey={(a) => a.key} colgroup empty={<p className="gear__note">Not enough plays yet to check your setup.</p>} />
    </div>
  );
}

function Result({ advice: a }: { advice: Advice }): ReactNode {
  if (a.verdict === "unknown") return <span className="gear-tip__unknown">Not enough plays yet</span>;
  if (a.verdict === "keep")
    return (
      <span className="gear-tip__result gear-tip__result--fits">
        <IconCheck /> Fits
      </span>
    );
  return (
    <>
      <span className="gear-tip__result gear-tip__result--change">
        <IconWarn /> Change
      </span>
      {a.changes.map((c) => (
        <span key={c.setting} className="gear-tip__change">
          <span>{c.setting}</span> <b>{fromTo(c.now, c.to)}</b>
        </span>
      ))}
    </>
  );
}

/** "58 to 62.1 mm": the unit once when both have the same. */
function fromTo(now: string | null, to: string): string {
  if (!now) return to;
  const unit = / \S+$/.exec(to)?.[0];
  return `${unit && now.endsWith(unit) ? now.slice(0, -unit.length) : now} to ${to}`;
}
