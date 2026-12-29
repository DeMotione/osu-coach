import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";

import { api, type Schemas, unwrap } from "../api/client";
import { useAnalysedReplays } from "../api/queries";
import { fmt, int, NONE, pct } from "../lib/format";
import { dayLabel } from "../lib/progressTime";
import { Button, ButtonLink, type Column, DataTable, Hint } from "../shared";
import { ModsIcons } from "./ModsIcons";

type Play = Schemas["ProgressPlay"];

const RESULT = { "full combo": "Full combo", passed: "Passed", failed: "Failed" } as const;

const COLUMNS: Column<Play>[] = [
  { key: "played", header: "Played", cell: (r) => <PlayedAt iso={r.played_at} />, value: (r) => r.played_at },
  { key: "map", header: "Map", cell: (r) => <PlayMap name={r.map} />, value: (r) => r.map },
  {
    key: "mods",
    header: "Mods",
    cell: (r) => (r.mods && r.mods !== "NM" ? <ModsIcons mods={r.mods} /> : <span className="visually-hidden">No mods</span>),
    value: (r) => r.mods,
  },
  { key: "stars", header: "SR", cell: (r) => fmt(r.stars, 2), value: (r) => r.stars, align: "center" },
  { key: "acc", header: "Accuracy", cell: (r) => pct(r.accuracy, 2), value: (r) => r.accuracy, align: "right" },
  {
    key: "combo",
    header: "Combo",
    cell: (r) => <>{int(r.combo)}{r.map_combo ? <span className="period-plays__of"> / {int(r.map_combo)}</span> : null}</>,
    value: (r) => r.combo,
    align: "right",
  },
  { key: "miss", header: "Misses", cell: (r) => int(r.misses), value: (r) => r.misses, align: "right" },
  {
    key: "result",
    header: "Result",
    cell: (r) => <span className={`period-plays__result--${r.result.replace(" ", "-")}`}>{RESULT[r.result]}</span>,
    value: (r) => r.result,
    align: "right",
  },
];

const rowKey = (r: Play, i: number) => `${r.played_at}-${i}`;

/** The plays of one period, the newest chosen first, and what can be done with the chosen one. ``head``: puts the
 * buttons into the section's head, above the table. */
export function PeriodPlays({ plays, label, head }: {
  plays: Play[];
  label: string;
  head: (buttons: ReactNode) => ReactNode;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = plays.findIndex((r, i) => rowKey(r, i) === picked);
  const play = plays[chosen] ?? plays[0];
  const file = useReplayFile(play);
  const why = !play ? "Choose a play first." : file.pending ? "Looking for its replay file." : "The replay file of this play wasn't found.";
  return (
    <>
      {head(
        <>
          <PlayLink to={file.path && `/practice?tab=fc&path=${encodeURIComponent(file.path)}`} why={why}>I want to FC this</PlayLink>
          <PlayLink to={file.path && `/check?path=${encodeURIComponent(file.path)}`} why={why} white>Detailed map analysis</PlayLink>
        </>,
      )}
      <div className="period-plays">
        <DataTable
          label={label}
          rows={plays}
          columns={COLUMNS}
          rowKey={rowKey}
          selected={play ? rowKey(play, Math.max(0, chosen)) : null}
          onSelect={(_, key) => key && setPicked(key)}
          maxHeight={572}
          colgroup
        />
      </div>
    </>
  );
}

/** Opens the chosen play on another page; off, with the reason on hover and focus, when there is no replay to open. */
function PlayLink({ to, why, white, children }: { to: string | null; why: string; white?: boolean; children: string }) {
  const variant = white ? "white" : undefined;
  if (to) return <ButtonLink variant={variant} to={to}>{children}</ButtonLink>;
  return (
    <span className="period-plays__off">
      <Hint text={why}><Button variant={variant} disabled>{children}</Button></Hint>
    </span>
  );
}

/** Where the replay of a play is: among the analysed replays, else found by its map among every replay known. The
 * saved plays don't carry their file: the time played (to the second) and the map tell which it is. */
function useReplayFile(play: Play | undefined): { path: string | null; pending: boolean } {
  const analysed = useAnalysedReplays();
  const mine = analysed.data?.find((r) => r.played_at === play?.played_at && r.misses === play?.misses && r.combo === play?.combo);
  const search = !!play?.played_at && !analysed.isPending && !mine;
  const known = useQuery({
    queryKey: ["check", "replays", "of", play?.map],
    queryFn: () => unwrap(api.GET("/api/check/replays", { params: { query: { q: play?.map } } })),
    enabled: search,
  });
  if (!play?.played_at) return { path: null, pending: false };
  if (mine) return { path: mine.path, pending: false };
  const found = search ? known.data?.replays.find((r) => r.played_at === play.played_at && r.map === play.map && r.analysable) : undefined;
  return { path: found?.path ?? null, pending: analysed.isPending || known.isFetching };
}

/** "25 Dec 01:56" on this computer's clock; the year under it when it isn't this one. */
export function PlayedAt({ iso }: { iso: string | null }) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return <>{NONE}</>;
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return (
    <span className="period-plays__played">
      {dayLabel(d)} {time}
      {d.getFullYear() !== new Date().getFullYear() && <small>{d.getFullYear()}</small>}
    </span>
  );
}

/** The title, and under it the artist and the difficulty: a button, so the keyboard reaches the row (the row takes the
 * click). */
export function PlayMap({ name }: { name: string }) {
  const { title, rest } = mapParts(name);
  return (
    <button type="button" className="period-plays__map" title={name}>
      <span>{title}</span>
      {rest && <small>{rest}</small>}
    </button>
  );
}

/** "Artist – Title [Difficulty]" (or with a hyphen) in its parts; brackets inside the difficulty belong to it. */
function mapParts(name: string): { title: string; rest: string } {
  let open = -1;
  if (name.endsWith("]")) {
    let depth = 0;
    for (let i = name.length - 1; i >= 0; i--) {
      if (name[i] === "]") depth++;
      else if (name[i] === "[" && --depth === 0) {
        open = i;
        break;
      }
    }
  }
  const version = open > 0 ? name.slice(open + 1, -1) : "";
  const song = open > 0 ? name.slice(0, open).trim() : name;
  const dash = song.search(/ [–-] /);
  const artist = dash > 0 ? song.slice(0, dash) : "";
  return { title: dash > 0 ? song.slice(dash + 3) : song, rest: [artist, version].filter(Boolean).join(", ") };
}
