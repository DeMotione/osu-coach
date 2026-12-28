import { Legend } from "../shared";
import { share, type Judged } from "../lib/verdict";

/** Under a chart of judged groups: what its dashed line and its colours are, and the bars too few to tell. */
export function MissLegend({ groups, unit }: { groups: Judged[]; unit: string }) {
  const average = groups.find((g) => g.usual !== null)?.usual ?? null;
  const few = groups.some((g) => g.standing === "few" && g.rate !== null);
  return (
    <>
      <Legend
        items={[
          { label: average === null ? "Your average" : `Your average, ${share(average)}`, color: "text", line: "dashed" },
          { label: "Clearly worse", color: "bad" },
          { label: "Clearly better", color: "good" },
        ]}
      />
      {few && <p className="miss-few">A bar with a ? has too few {unit} to tell.</p>}
    </>
  );
}
