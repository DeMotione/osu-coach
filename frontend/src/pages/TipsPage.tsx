import { Link } from "react-router";

import type { Schemas } from "../api/client";
import { useTips } from "../api/queries";
import { useHasAnalysis } from "../lib/analysed";
import { Md } from "../lib/markdown";
import { tipSkill } from "../lib/tipSkill";
import { Alert, Button, ErrorCard, IconChevronRight, IconPractice, SectionHead, Skeleton } from "../shared";

type Tip = Schemas["TipOut"];

const IMPACT: Record<number, string> = { 3: "High impact", 2: "Medium impact", 1: "Nice to know" };

/** What else would help, from the strongest to nice to know (on Practice). */
export function TipCards({ onPractise }: { onPractise: (skill: string) => void }) {
  const analysed = useHasAnalysis();
  return analysed ? <Tips onPractise={onPractise} /> : null;
}

function Tips({ onPractise }: { onPractise: (skill: string) => void }) {
  const q = useTips();
  const tips = [...(q.data?.tips ?? [])].sort((a, b) => b.severity - a.severity);
  return (
    <section className="card tips">
      <SectionHead title="Other tips" hint="What else would help you, from the strongest to nice to know. Practise this changes the maps to that skill." />
      {!q.data ? (
        q.isPending ? <Skeleton height={120} /> : <ErrorCard error={q.error} onRetry={() => void q.refetch()} />
      ) : tips.length ? (
        <div className="tips__list">{tips.map((t, i) => <TipCard key={`${t.title}-${i}`} tip={t} onPractise={onPractise} />)}</div>
      ) : (
        <Alert tone="good">No clear problems found in these replays. Keep playing and analyse again later.</Alert>
      )}
      <p className="card__foot">What to change in your tablet area, sensitivity, offset or keys is on <Link to="/gear">Gear</Link>.</p>
    </section>
  );
}

function TipCard({ tip, onPractise }: { tip: Tip; onPractise: (skill: string) => void }) {
  const skill = tipSkill(tip);
  return (
    <article className={`tip tip--${tip.severity}`}>
      <p className="tip__impact">{IMPACT[tip.severity]}</p>
      <h3 className="tip__title">{tip.title}</h3>
      <div className="tip__text">
        <p>{tip.evidence}</p>
        {tip.settings.length > 0 && (
          <p>
            Suggested values:{" "}
            {tip.settings.map((s, i) => (
              <span key={s.name}>{i > 0 && ", "}<code>{s.name}</code> = {s.value}</span>
            ))}
          </p>
        )}
      </div>
      {tip.actions.length > 0 && (
        <details className="more">
          <summary><IconChevronRight /> What to do</summary>
          <ul className="list list--bullets">{tip.actions.map((a) => <li key={a}><Md>{a}</Md></li>)}</ul>
        </details>
      )}
      {skill && <Button className="tip__practise" onClick={() => onPractise(skill.key)}><IconPractice /> Practise {skill.name}</Button>}
    </article>
  );
}
