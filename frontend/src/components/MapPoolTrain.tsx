/**
 * Map Pool Practice's right column (map-pool-practice/SPEC.md, views 3, 5 and 6): the Map to Train box (a table row is
 * dragged into it, or sent by its six dots) and the search's loading state; and what it found, below the two columns
 * (:func:`MapPoolSuggestions`): Learning Fundamentals (Step 1 and Step 2: the same patterns made easier) and Similar
 * Maps. Every list is the app's map table (the one the
 * Comfort suggestions use), five at a time with Back / Forward / Other maps, as the Skill Development cards page.
 */
import { useState, type DragEvent } from "react";

import type { Schemas } from "../api/client";
import { cx } from "../lib/cx";
import { STAGE_SIZE, stageMaps, useRounds } from "../lib/playlist";
import { imageUrl, mapName, mmss, numbersWith, slotName, slotParts, type PoolRow } from "../lib/mapPool";
import { RATE_LIMITS, type PoolState, type Suggestions } from "../lib/poolStore";
import { Alert, Button, Card, EmptyState, IconDropTarget, IconMusic, IconX, RangeSlider, Section, Spinner } from "../shared";
import { ROW_DRAG_TYPE } from "./MapPoolTable";
import { MapTable } from "./MapTable";
import { StageNav } from "./StageNav";

const isRowDrag = (e: DragEvent) => Array.from(e.dataTransfer.types).includes(ROW_DRAG_TYPE);

export function MapPoolTrain({ row, search, dragging, onTrain, onClear, rates, onRates }: {
  /** the map in the box */
  row: PoolRow | null;
  /** a DT slot's speeds to look at (lazer's DT with a custom speed) */
  rates: [number, number];
  onRates: (rates: [number, number]) => void;
  search: PoolState["search"];
  /** a table row is being dragged */
  dragging: boolean;
  onTrain: (id: number) => void;
  onClear: () => void;
}) {
  const [over, setOver] = useState(false);
  const found = search?.status === "done" ? search.result : null;
  return (
    <div className="pool-train">
      <div className="pool-config__head">
        <h2 className="pool-config__title">2. Search for the Map Suggestions</h2>
        <p className="pool-config__text">Choose a map to train and get similar maps to practise on.</p>
      </div>
      <Card title="Map to Train" className="pool-train__card">
        <div
          className={cx("pool-train__drop", (dragging || over) && "pool-train__drop--active", row && !dragging && "pool-train__drop--filled")}
          onDragOver={(e) => {
            if (!isRowDrag(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            setOver(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
          }}
          onDrop={(e) => {
            setOver(false);
            if (!isRowDrag(e)) return;
            e.preventDefault();
            const id = Number(e.dataTransfer.getData(ROW_DRAG_TYPE));
            if (Number.isFinite(id)) onTrain(id);
          }}
        >
          {row && !dragging ? (
            <ChosenMap row={row} onClear={onClear} rates={rates} onRates={onRates} wide={!!found} />
          ) : (
            <div className="pool-train__empty">
              <IconDropTarget width={36} height={36} />
              <div className="pool-train__empty-title">{dragging ? "Drop it here" : "Drop a map here"}</div>
              <p>Hold a map in the table and drag it into this box.</p>
            </div>
          )}
        </div>
        {search?.status === "loading" && (
          <div className="pool-train__loading" role="status">
            <Spinner />
            <div className="pool-train__loading-title">Finding the best maps to train on</div>
            <p>Looking for maps that play like this one. To switch, drag another map into the box.</p>
          </div>
        )}
        {search?.status === "error" && <Alert tone="bad">{search.error}</Alert>}
      </Card>
    </div>
  );
}

/**
 * What the search found (view 6), below the two columns: Learning Fundamentals (Step 1 and Step 2) and Similar Maps.
 * Nothing while the search runs or before a map is chosen.
 */
export function MapPoolSuggestions({ row, search }: { row: PoolRow | null; search: PoolState["search"] }) {
  const found = search?.status === "done" ? search.result : null;
  const ar = row ? numbersWith(row.slot, row.map.difficulties[row.diff]).ar : null;
  /** The note over a list filled with maps of another AR, to play with Difficulty Adjust. */
  const adjustNote = (list: "similar" | "step1" | "step2") =>
    found?.adjusted.includes(list) && ar !== null
      ? `No map at AR ${ar.toFixed(1)} has these patterns, so these are maps of another AR: play them in osu!lazer with Difficulty Adjust set to AR ${ar.toFixed(1)}.`
      : null;
  if (!found) return null;
  return (
    <div className="pool-suggestions__list">
      <Card title="Learning Fundamentals" className="pool-train__fundamentals">
        <div className="pool-train__steps">
          <StepMaps
            title="Step 1: easier patterns, same approach rate"
            lead="Similar maps, but with a lower star rating and easier patterns: to read the approach rate and aim the patterns."
            maps={found.step1}
            note={adjustNote("step1")}
            none="No easier map with these patterns at about this approach rate and BPM."
          />
          <StepMaps
            title="Step 2: easier patterns, lower BPM"
            lead="Similar patterns, but with a lower BPM and the slightly lower approach rate the map has at that speed: to tap and react to the patterns before speeding up."
            maps={found.step2}
            note={adjustNote("step2")}
            none="No slower map with these patterns at about the approach rate the map has at that speed."
          />
        </div>
      </Card>
      <SimilarMaps found={found} note={adjustNote("similar")} />
    </div>
  );
}

/** A list of maps five at a time: the app's map table and, when there are more than five, Back / Forward / Other
 * maps (the Skill Development cards' StageNav). A new list starts at its first five. */
function usePagedMaps(maps: Schemas["MapRow"][], none: string) {
  const { rounds, move } = useRounds(maps);
  const shown = stageMaps(maps, rounds("maps").at);
  const nav =
    maps.length > STAGE_SIZE ? (
      <StageNav rounds={rounds("maps")} first={shown.first} count={shown.maps.length} total={maps.length} onMove={(to) => move("maps", to)} />
    ) : null;
  const table = maps.length ? <MapTable maps={shown.maps} dense /> : <EmptyState title="No maps found">{none}</EmptyState>;
  return { nav, table };
}

/** One step of Learning Fundamentals: its title and what it trains, its maps with their navigation above them. */
function StepMaps({ title, lead, maps, note, none }: {
  title: string;
  lead: string;
  maps: Schemas["MapRow"][];
  /** the list's maps are played with Difficulty Adjust: why */
  note: string | null;
  none: string;
}) {
  const { nav, table } = usePagedMaps(maps, none);
  return (
    // always five parts (title, what it trains, the Difficulty Adjust note, paging, table): side by side, the two
    // steps share their rows, so their notes and tables start at the same height whatever their texts' lengths
    <Section title={title}>
      <p className="pool-train__lead">{lead}</p>
      <div className="pool-train__note">{note && <Alert tone="info">{note}</Alert>}</div>
      <div className="pool-train__nav">{nav}</div>
      <div className="pool-train__table">{table}</div>
    </Section>
  );
}

/** Similar Maps, with the navigation in the card's corner. */
function SimilarMaps({ found, note }: { found: Suggestions; note: string | null }) {
  const { nav, table } = usePagedMaps(
    found.similar,
    "No map has the same approach rate, a similar BPM and star rating and the same patterns.",
  );
  return (
    <Card title="Similar Maps" className="pool-train__similar" actions={nav}>
      <p className="pool-train__lead">
        Maps that are very similar to the map you chose{found.kind.length ? `: ${kindText(found.kind)} like it, in the same mod.` : "."}
      </p>
      {note && <Alert tone="info">{note}</Alert>}
      {!found.patterns && (
        <Alert tone="info">
          This map's patterns couldn't be compared, only its numbers: its file was added before they were kept. Add its
          .osu or .osz file again (Missing a map?) to find maps with the same patterns.
        </Alert>
      )}
      {table}
    </Card>
  );
}

const KINDS: Record<string, string> = { streams: "streams", bursts: "bursts", jumps: "jumps", sliders: "sliders" };
/** "streams and jumps" */
function kindText(kind: string[]): string {
  const words = kind.map((k) => KINDS[k] ?? k);
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0];
}

/**
 * A DT slot's speeds to look at (osu!lazer plays DT at any speed): the slider only moves a draft, and Apply searches
 * with it, so moving a handle doesn't search at every step (and move the page under the pointer).
 */
function SpeedRange({ rates, onApply }: { rates: [number, number]; onApply: (rates: [number, number]) => void }) {
  const [draft, setDraft] = useState<[number, number]>(rates);
  const [applied, setApplied] = useState(rates);
  if (applied !== rates) {
    // applied elsewhere (another map, the page opened again): the slider shows it
    setApplied(rates);
    setDraft(rates);
  }
  const changed = draft[0] !== rates[0] || draft[1] !== rates[1];
  return (
    <div
      className="pool-train__speed"
      title="osu!lazer can play DT at any speed: maps that match at another speed are listed with it (osu!stable: 1.50× only)"
    >
      <RangeSlider label="DT speed (osu!lazer)" min={RATE_LIMITS[0]} max={RATE_LIMITS[1]} step={0.01} value={draft} onChange={setDraft} format={(v) => `${v.toFixed(2)}×`} />
      <Button variant="primary" size="sm" className="pool-train__apply" disabled={!changed} onClick={() => onApply(draft)}>
        Apply
      </Button>
    </div>
  );
}

/** The map in the box: its slot, name, difficulty, image and numbers with the slot's mod, and an X that empties it. */
function ChosenMap({ row, onClear, rates, onRates, wide }: {
  row: PoolRow;
  onClear: () => void;
  rates: [number, number];
  onRates: (rates: [number, number]) => void;
  /** results are shown (view 6): one row, the image right before the numbers; else (view 5) the numbers below */
  wide: boolean;
}) {
  const d = row.map.difficulties[row.diff];
  const n = numbersWith(row.slot, d);
  const image = imageUrl(d);
  const [broken, setBroken] = useState<string | null>(null);
  const info = (
    <div className="pool-train__info">
      <span className={cx("pool-train__slot", row.slot && `slot--${slotParts(row.slot).mod.toLowerCase()}`)}>
        {row.slot ? slotName(row.slot) : "No slot yet"}
      </span>
      <div className="pool-train__name">{mapName(row.map)}</div>
      <div className="pool-train__diff">{d.name}</div>
    </div>
  );
  const art =
    image && broken !== image ? (
      <img className="pool-train__image" src={image} alt="" onError={() => setBroken(image)} />
    ) : (
      <div className="pool-train__image pool-train__image--none" aria-hidden="true">
        <IconMusic width={28} height={28} />
      </div>
    );
  const numbers = (
    <dl className="pool-train__numbers">
      <div><dt>SR</dt><dd>{n.stars === null ? "—" : `${n.stars.toFixed(2)} ★`}</dd></div>
      <div><dt>BPM</dt><dd>{Math.round(n.bpm)}</dd></div>
      <div><dt>AR</dt><dd>{n.ar.toFixed(1)}</dd></div>
      <div><dt>Length</dt><dd>{mmss(n.length)}</dd></div>
    </dl>
  );
  const clear = (
    <Button variant="ghost" icon aria-label="Take this map out of the box" onClick={onClear}>
      <IconX />
    </Button>
  );
  const speed = row.slot && slotParts(row.slot).mod === "DT" ? <SpeedRange rates={rates} onApply={onRates} /> : null;
  return wide ? (
    <div className="pool-train__map">
      <div className="pool-train__top">
        <div className="pool-train__row">
          {info}
          {art}
          {numbers}
        </div>
        {clear}
      </div>
      {speed}
    </div>
  ) : (
    <div className="pool-train__map">
      <div className="pool-train__top">
        {info}
        {art}
        {clear}
      </div>
      {numbers}
      {speed}
    </div>
  );
}
