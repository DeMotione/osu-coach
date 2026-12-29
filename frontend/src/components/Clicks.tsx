import { useCallback } from "react";

import type { Schemas } from "../api/client";
import { clicksChart } from "../charts/aim";
import { Chart } from "../charts/Chart";
import type { ChartTheme } from "../charts/palette";
import { ChartPanel, EmptyState, Legend } from "../shared";

/** The clicks chart on its ground; how to read it (``clicksCaption``) goes in its card's "?" hint. */
export function ClicksView({ clicks, empty = "Not enough clicks yet" }: { clicks: Schemas["Clicks"]; empty?: string }) {
  const build = useCallback((t: ChartTheme) => clicksChart(clicks, t), [clicks]);
  if (!clicks.enough) {
    return (
      <ChartPanel className="drawing clicks">
        <EmptyState title={empty} />
      </ChartPanel>
    );
  }
  return (
    <ChartPanel
      className="drawing clicks"
      legend={
        <Legend
          items={[
            { label: "Hit", color: "accent", dot: true },
            { label: "Aim miss", color: "bad", dot: true },
            { label: <span className="clicks__average">Average</span>, color: "text" },
          ]}
        />
      }
    >
      <Chart build={build} height={0} label={clicks.view === "screen" ? "Where your clicks land on screen" : "Where your clicks land along the jump"} />
    </ChartPanel>
  );
}
