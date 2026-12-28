import { type MouseEvent, useCallback, useEffect, useRef, useState } from "react";

import type { Schemas } from "../api/client";
import { useMeta } from "../api/queries";
import { breakdownLines } from "../lib/breakdown";
import { clock, fmt, mapName, NONE } from "../lib/format";
import { ModsIcons } from "./ModsIcons";
import { OpenInLazer } from "./OpenInLazer";
import { Button, ButtonAnchor, type Column, DataTable, EmptyState, IconCheck, IconExternal } from "../shared";

type MapRow = Schemas["MapRow"];

/** A map's F(m); clicking it shows how it adds up, its terms as a short list. Where the table lays the list over the
 * rows (a wide table), it opens in the top layer, under the value (above it without room below) and following it as
 * the page scrolls: an absolutely placed list stayed inside its card, under the next card (#167). In a narrow card
 * it opens in place. */
function Score({ map }: { map: MapRow }) {
  const meta = useMeta();
  const label = (key: string) => meta.data?.skills.find((s) => s.key === key)?.label ?? key;
  const lines = breakdownLines(map.breakdown, map.stars, map.skill_demand, label);
  const score = fmt(map.formula_score, 4);
  const details = useRef<HTMLDetailsElement>(null);
  const list = useRef<HTMLDListElement>(null);
  const [floating, setFloating] = useState(false);
  const place = useCallback(() => {
    const at = details.current?.querySelector("summary")?.getBoundingClientRect();
    const l = list.current;
    if (!at || !l) return;
    const below = at.bottom + 4;
    const above = at.top - l.offsetHeight - 4;
    l.style.top = `${below + l.offsetHeight > window.innerHeight - 8 && above >= 8 ? above : below}px`;
    l.style.left = `${Math.max(8, Math.min(at.right - l.offsetWidth, window.innerWidth - l.offsetWidth - 8))}px`;
  }, []);
  // where the table floats it over the rows, the calculation goes to the top layer, above the next card (#167);
  // in a narrow card it is part of the card
  const float = () => {
    const l = list.current;
    if (!l || typeof l.showPopover !== "function" || l.matches(":popover-open")) return;
    if (getComputedStyle(l).position !== "absolute") return;
    l.setAttribute("popover", "manual");
    l.showPopover();
    place();
    setFloating(true);
  };
  const sink = () => {
    const l = list.current;
    if (!l?.hasAttribute("popover")) return;
    if (l.matches(":popover-open")) l.hidePopover();
    l.removeAttribute("popover");
    l.style.top = l.style.left = "";
    setFloating(false);
  };
  // opened by a click (or Enter / Space): on top in the same moment, not a frame later in the toggle event (#167)
  const click = (event: MouseEvent<HTMLElement>) => {
    const d = details.current;
    if (!d) return;
    event.preventDefault();
    d.open = !d.open;
    if (d.open) float();
    else sink();
  };
  // opened or closed any other way (find in page, ...)
  const toggle = () => (details.current?.open ? float() : sink());
  useEffect(() => {
    if (!floating) return;
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [floating, place]);
  if (!lines.length) return score;
  return (
    <details ref={details} className="map-breakdown" onToggle={toggle}>
      <summary title="How it adds up" onClick={click}>{score}</summary>
      <dl ref={list}>
        {lines.map((line) => (
          <div key={line.label}>
            <dt>{line.label}</dt>
            <dd>{line.value}</dd>
            <dd className="map-breakdown__detail">{line.detail}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

const COLUMNS: Column<MapRow>[] = [
  { key: "map", header: "Map", cell: (m) => mapName(m), strong: true, wrap: true },
  { key: "mods", header: "Mods", cell: (m) => <ModsIcons mods={m.mods} rate={m.rate} />, value: (m) => `${m.mods}:${m.rate}` },
  { key: "stars", header: "Difficulty", cell: (m) => fmt(m.stars, 2, " ★"), value: (m) => m.stars, align: "right",
    title: "Star rating for the displayed mods and playback rate." },
  { key: "bpm", header: "BPM", cell: (m) => fmt(m.bpm, 0), value: (m) => m.bpm, align: "right" },
  { key: "ar", header: "AR", cell: (m) => fmt(m.ar, 1), value: (m) => m.ar, align: "right" },
  { key: "length", header: "Length", cell: (m) => clock(m.length_s), value: (m) => m.length_s, align: "right" },
  { key: "why", header: "Why this map", cell: (m) => m.why, wrap: true, title: "The patterns it has for the skill." },
  { key: "demand", header: "Skill demand", cell: (m) => fmt(m.skill_demand, 1), value: (m) => m.skill_demand, align: "center",
    title: "How much the map asks of the target skill, 0–100." },
  { key: "score", header: "F(m)", cell: (m) => <Score map={m} />, value: (m) => m.formula_score, align: "right",
    title: "Goal-conditioned ranking score; higher is better within this goal. Click a value to see how it adds up: each " +
      "term is 0 at best and lower the further the map is from what this goal asks." },
  {
    key: "link",
    header: "Link",
    cell: (m) =>
      m.url ? (
        <span className="map-links">
          <ButtonAnchor variant="ghost" size="sm" icon href={m.url}
            aria-label="Open on the osu! website" title="Open on the osu! website">
            <IconExternal width={16} height={16} />
          </ButtonAnchor>
          <OpenInLazer beatmapId={m.beatmap_id} iconOnly />
        </span>
      ) : NONE,
    value: () => null,
  },
];

/** A map's name, with a check once it is finished. */
function MapDone({ map, done }: { map: MapRow; done: boolean }) {
  if (!done) return mapName(map);
  return (
    <span className="map-done">
      <span className="badge badge--good" title="You finished this map: making the playlist again leaves it out">
        <IconCheck width={12} height={12} /> Completed
      </span>
      {mapName(map)}
    </span>
  );
}

/** For narrow cards: the map columns that matter most, with F(m) and its calculation. */
const COMPACT = COLUMNS.filter((c) => ["map", "mods", "stars", "bpm", "length", "demand", "score", "link"].includes(c.key));

type PageItem = number | "left-gap" | "right-gap";

function pageItems(page: number, pages: number): PageItem[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1);
  if (page <= 3) return [1, 2, 3, "right-gap", pages];
  if (page >= pages - 2) return [1, "left-gap", pages - 2, pages - 1, pages];
  return [1, "left-gap", page - 1, page, page + 1, "right-gap", pages];
}

function MapPagination({ page, pages, total, onPageChange }: {
  page: number;
  pages: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const [openGap, setOpenGap] = useState<"left-gap" | "right-gap" | null>(null);
  const [jump, setJump] = useState("");
  const [invalid, setInvalid] = useState(false);
  const jumpInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (openGap) jumpInput.current?.focus();
  }, [openGap]);

  const choosePage = (next: number) => {
    onPageChange(next);
    setOpenGap(null);
    setJump("");
    setInvalid(false);
  };

  return (
    <nav className="map-pagination" aria-label="Map pages">
      <span className="map-pagination__count">Showing {(page - 1) * 5 + 1}–{Math.min(page * 5, total)} of {total} maps</span>
      <div className="map-pagination__links">
        <button type="button" className="map-pagination__step" disabled={page === 1} onClick={() => choosePage(page - 1)}>‹ Previous</button>
        {pageItems(page, pages).map((item) => typeof item === "number" ? (
          <button key={item} type="button" className={`map-pagination__page${item === page ? " is-current" : ""}`}
            aria-label={`Page ${item}`} aria-current={item === page ? "page" : undefined} onClick={() => choosePage(item)}>{item}</button>
        ) : openGap === item ? (
          <input key={item} ref={jumpInput} className="map-pagination__jump" type="text" inputMode="numeric"
            aria-label={`Page number, 1 to ${pages}; press Enter to go`} aria-invalid={invalid} value={jump}
            onChange={(event) => { setJump(event.target.value.replace(/\D/g, "")); setInvalid(false); }}
            onKeyDown={(event) => {
              if (event.key === "Escape") { setOpenGap(null); setJump(""); setInvalid(false); }
              if (event.key === "Enter") {
                const next = Number(jump);
                if (jump && Number.isInteger(next) && next >= 1 && next <= pages) choosePage(next);
                else setInvalid(true);
              }
            }}
          />
        ) : (
          <button key={item} type="button" className="map-pagination__gap" aria-label="Enter a page number"
            title="Enter a page number" onClick={() => { setOpenGap(item); setJump(""); setInvalid(false); }}>…</button>
        ))}
        <button type="button" className="map-pagination__step" disabled={page === pages} onClick={() => choosePage(page + 1)}>Next ›</button>
      </div>
    </nav>
  );
}

/** Maps with the same columns everywhere (``compact``: fewer, for half-width cards); ``onHide`` adds a button to
 * never suggest a map again. ``dense``: tables side by side on a wide page (Map Pool Practice): a tighter table on
 * fixed shares of its width, a table as long as the page has room for one (not only the table: it turns into cards
 * on a phone, not at 880px of its own). */
export function MapTable({ maps, maxHeight, onHide, done, compact = false, dense = false }: {
  maps: MapRow[];
  maxHeight?: number;
  onHide?: (m: MapRow) => void;
  /** Maps finished since the list was made: marked with a check instead of leaving it. */
  done?: ReadonlySet<string>;
  compact?: boolean;
  dense?: boolean;
}) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(maps.length / 5));
  const shownPage = Math.min(page, pages);
  const plain = compact ? COMPACT : COLUMNS;
  const base = done?.size
    ? plain.map((c) => (c.key === "map" ? { ...c, cell: (m: MapRow) => <MapDone map={m} done={done.has(m.md5)} /> } : c))
    : plain;
  const columns: Column<MapRow>[] = onHide
    ? [
        ...base,
        {
          key: "hide",
          header: "",
          value: () => null,
          cell: (m) => (
            <Button variant="ghost" size="sm" title="Never suggest this map again" onClick={() => onHide(m)}>
              Hide
            </Button>
          ),
        },
      ]
    : base;
  return (
    <div className={compact ? "map-table map-table--compact" : dense ? "map-table map-table--dense" : "map-table"}>
    <DataTable
      label="Maps"
      rows={maps.slice((shownPage - 1) * 5, shownPage * 5)}
      columns={columns}
      rowKey={(m) => m.configuration_id ?? m.md5}
      maxHeight={maxHeight}
      empty={<EmptyState title="No maps found for this." />}
      colgroup={!compact} /* the same column widths in every table of a page, so the goals' tables line up */
    />
    {maps.length > 5 && <MapPagination page={shownPage} pages={pages} total={maps.length} onPageChange={setPage} />}
    </div>
  );
}
