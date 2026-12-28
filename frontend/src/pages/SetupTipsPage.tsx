import { useCallback, useEffect, useRef, useState } from "react";

import type { Schemas } from "../api/client";
import { useSaveSetup, useSetup, useSetupTips } from "../api/queries";
import { AreaPreview } from "../components/AreaPreview";
import { AimDetails, ClientField, KeyDetails, setupToSave, type Setup, type SetupPatch } from "../components/SetupForm";
import { ApplyStatus, Card, Field, IconCheck, Page, QueryView, Row, Segmented } from "../shared";

type Advice = Schemas["SetupAdvice"];

/** Setup Settings: what the player plays with (their aim device, their keys), always at the top and saved as it is
 * changed, so every page (the tablet beside a replay, the tips) follows it at once; then what to change in it. */
export default function SetupTipsPage() {
  const q = useSetupTips();
  const setup = useSetup();
  return (
    <Page title="Setup Settings">
      {/* the setup doesn't need analysed replays: what was entered (here or in the setup guide) is always shown */}
      {setup.data && <SetupCards saved={setup.data} />}
      <QueryView query={q}>{(page) => <AdviceCard advice={page.advice} />}</QueryView>
    </Page>
  );
}

const SAVE_AFTER_MS = 600; // a pause in typing: saved

type Part = "aim" | "keys";

/** The aim device and the keys, each in its own card, saved a moment after each change (and when leaving). */
function SetupCards({ saved }: { saved: Setup }) {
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
  const sent = useRef(JSON.stringify(setupToSave(saved)));

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const next = pending.current;
    pending.current = null;
    setWaiting(false);
    if (!next) return;
    const body = setupToSave(next);
    sent.current = JSON.stringify(body);
    send.current(body);
  }, []);
  // leaving the page saves what is still waiting
  useEffect(() => flush, [flush]);
  // the setup changed elsewhere (the setup guide): shown here, unless a change made here is on its way
  useEffect(() => {
    const json = JSON.stringify(setupToSave(saved));
    if (json === sent.current || pending.current) return;
    sent.current = json;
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
    part !== where ? (
      <ApplyStatus>Saved as you change it.</ApplyStatus>
    ) : isError ? (
      <ApplyStatus state="bad">Not saved: {error?.message}</ApplyStatus>
    ) : isPending || waiting ? (
      <ApplyStatus state="pending">Saving…</ApplyStatus>
    ) : (
      <ApplyStatus state="good">Saved: every page uses it now.</ApplyStatus>
    );

  const aim = (patch: SetupPatch) => change("aim", patch);
  const keys = (patch: SetupPatch) => change("keys", patch);
  return (
    <Row>
      <Card className="setup-card" title="Aim" hint="Your tablet and its area, or your mouse: the Aim page and the replay player draw your area, and the tips give you an area or sensitivity to try." foot={status("aim")}>
        <Field label="Aim with">
          <Segmented label="Aim with" block value={s.device} onChange={(v) => aim({ device: v })} options={[{ value: "tablet", label: "Tablet" }, { value: "mouse", label: "Mouse" }]} />
        </Field>
        <AimDetails value={s} onChange={aim} />
        <AreaPreview setup={s} />
      </Card>
      <Card className="setup-card" title="Tapping" hint="Your keys and their settings: the tips give you the values to change on a rapid-trigger keyboard or a SayoDevice." foot={status("keys")}>
        <Field label="Keys">
          <Segmented
            label="Keys"
            block
            value={s.keyboard}
            onChange={(v) => keys({ keyboard: v })}
            options={[
              { value: "standard", label: "Keyboard" },
              { value: "rapid_trigger", label: "Rapid trigger" },
              { value: "sayo", label: "SayoDevice" },
            ]}
          />
        </Field>
        <KeyDetails value={s} onChange={keys} />
        <ClientField value={s} onChange={keys} />
      </Card>
    </Row>
  );
}

/** What to change in the setup, with the exact values, and what to keep. */
function AdviceCard({ advice }: { advice: Advice[] }) {
  const changes = advice.filter((a) => a.verdict === "change");
  const rest = advice.filter((a) => a.verdict !== "change");
  return (
    <Card
      title="Setup tips"
      hint="A change shows up only when it is big enough to feel and your misses show it costs you; then you get the exact new value. Everything else: keep it. After you change a setting in Aim or Tapping, it is checked again only on the plays you make with it."
    >
      <p className="setup-verdict">
        {changes.length ? `${changes.length} ${changes.length === 1 ? "change" : "changes"} to try` : "Your setup fits: nothing to change."}
      </p>
      {changes.map((a) => (
        <ChangeItem key={a.key} advice={a} />
      ))}
      <ul className="setup-rows">
        {rest.map((a) => (
          <li key={a.key} className={`setup-row setup-row--${a.verdict}`}>
            <span className="setup-row__mark" aria-label={a.verdict === "keep" ? "keep" : "not enough data yet"}>
              {a.verdict === "keep" ? <IconCheck /> : "?"}
            </span>
            <span className="setup-row__title">{a.title}</span>
            <span className="setup-row__why">{a.why}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ChangeItem({ advice: a }: { advice: Advice }) {
  return (
    <section className="setup-change">
      <h3 className="setup-change__title">{a.title}</h3>
      <p className="setup-change__why">{a.why}</p>
      <ul className="setup-change__values">
        {a.changes.map((c) => (
          <li key={c.setting}>
            <span className="setup-change__setting">{c.setting}</span>
            {c.now && (
              <>
                <span className="setup-change__now">{c.now}</span>
                <span aria-hidden="true">→</span>
              </>
            )}
            <strong className="setup-change__to">{c.to}</strong>
          </li>
        ))}
      </ul>
      {a.where && <p className="small muted">{a.where}</p>}
    </section>
  );
}
