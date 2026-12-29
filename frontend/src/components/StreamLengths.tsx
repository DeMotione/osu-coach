import type { Schemas } from "../api/client";
import { useTapping } from "../api/queries";
import { int } from "../lib/format";
import { cx } from "../lib/cx";
import { type Column, DataTable, SectionHead } from "../shared";

type Speed = Schemas["FallBehindSpeedGroup"];

/** "210–239 BPM" → "210 to 239" */
const speed = (group: string) => group.replace(/\s*BPM$/, "").replace("–", " to ");

/** Above a stamina plan: how far off the notes are at the start and at the end of the longest streams, by speed. */
export function StreamLengths() {
  const fall = useTapping().data?.fall_behind;
  const rows = fall?.available ? (fall.by_speed_groups ?? []) : [];
  if (!fall || !rows.length) return null;
  const worst = (r: Speed) => r.group === fall.worst_speed;
  const columns: Column<Speed>[] = [
    { key: "speed", header: "Speed in BPM", strong: true, cell: (r) => <span className={cx("stream-lengths__speed", worst(r) && "stream-lengths__worst")}>{speed(r.group)}</span>, value: (r) => Number.parseInt(r.group, 10) },
    { key: "first", header: "First note", cell: (r) => `${r.first.toFixed(0)}%`, value: (r) => r.first, align: "right" },
    { key: "last", header: "Last note", cell: (r) => <span className={worst(r) ? "stream-lengths__worst" : undefined}>{r.last.toFixed(0)}%</span>, value: (r) => r.last, align: "right" },
    { key: "notes", header: "Longest stream", cell: (r) => int(r.notes), value: (r) => r.notes, align: "right" },
  ];
  return (
    <section className="card plan-step stream-lengths">
      <SectionHead title="Stream lengths to practise" hint="Your error in % of the time between notes, at the first and the last note of your longest streams." />
      {fall.worst_speed && (
        <p className="plan-step__text">Your stamina gives in most at {speed(fall.worst_speed)} BPM. Practise long streams at that speed.</p>
      )}
      <DataTable label="Stream lengths by speed" rows={rows} columns={columns} rowKey={(r) => r.group} />
    </section>
  );
}

/** What to do in a stamina plan's first two steps; until streams are measured, the text every skill has. */
export function StaminaText({ step, otherwise }: { step: "Warm-up" | "Comfort"; otherwise: string }) {
  const fall = useTapping().data?.fall_behind;
  if (!fall?.available) return otherwise;
  if (step === "Warm-up") return fall.comfort_notes ? `10 minutes. Comfortable streams, up to ${fall.comfort_notes} notes.` : otherwise;
  const [from, to] = fall.practice_notes ?? [];
  return from && to ? `20 to 30 minutes. Streams of ${from} to ${to} notes, a little below your top speed.` : otherwise;
}
