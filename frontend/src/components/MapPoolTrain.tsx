/**
 * Map Pool Practice's right column (map-pool-practice/SPEC.md, views 3, 5 and 6): the Map to Train box (a table row is
 * dragged into it, or sent by its six dots), the search's loading state, and what it found: Learning Fundamentals
 * (its two easier lists come later) and Similar Maps, in the app's map table (the one Comfort suggestions use).
 */
import { useState, type DragEvent } from "react";

import { cx } from "../lib/cx";
import { STAGE_SIZE, stageMaps, useRounds } from "../lib/playlist";
import { imageUrl, mapName, mmss, numbersWith, slotName, slotParts, type PoolRow } from "../lib/mapPool";
import type { PoolState, Suggestions } from "../lib/poolStore";
import { Alert, Button, Card, EmptyState, IconDropTarget, IconMusic, IconX, Section, Spinner } from "../shared";
import { ROW_DRAG_TYPE } from "./MapPoolTable";
import { MapTable } from "./MapTable";
import { StageNav } from "./StageNav";

const isRowDrag = (e: DragEvent) => Array.from(e.dataTransfer.types).includes(ROW_DRAG_TYPE);

export function MapPoolTrain({ row, search, dragging, onTrain, onClear }: {
  /** the map in the box */
  row: PoolRow | null;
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
            <ChosenMap row={row} onClear={onClear} />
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
      {found && (
        <>
          <Card title="Learning Fundamentals" className="pool-train__fundamentals">
            <Section title="Step 1: easier patterns, same approach rate">
              <p className="pool-train__lead">Similar maps, but with a lower star rating and easier patterns.</p>
              <EmptyState title="Coming soon">This list is added in a later step.</EmptyState>
            </Section>
            <Section title="Step 2: easier patterns, lower BPM">
              <p className="pool-train__lead">Similar patterns, but with a lower BPM.</p>
              <EmptyState title="Coming soon">This list is added in a later step.</EmptyState>
            </Section>
          </Card>
          <SimilarMaps found={found} />
        </>
      )}
    </div>
  );
}

/** Similar Maps, five at a time with Back / Forward / Other maps in the card's corner, as the Skill Development and
 * playlist cards page through theirs. */
function SimilarMaps({ found }: { found: Suggestions }) {
  const maps = found.similar;
  const { rounds, move } = useRounds(maps); // a new search starts at its first five
  const shown = stageMaps(maps, rounds("similar").at);
  return (
    <Card
      title="Similar Maps"
      className="pool-train__similar"
      actions={
        maps.length > STAGE_SIZE && (
          <StageNav rounds={rounds("similar")} first={shown.first} count={shown.maps.length} total={maps.length} onMove={(to) => move("similar", to)} />
        )
      }
    >
      <p className="pool-train__lead">
        Maps that are very similar to the map you chose{found.kind.length ? `: ${kindText(found.kind)} like it, in the same mod.` : "."}
      </p>
      {!found.patterns && (
        <Alert tone="info">
          This map's patterns couldn't be compared, only its numbers: its file was added before they were kept. Add its
          .osu or .osz file again (Missing a map?) to find maps with the same patterns.
        </Alert>
      )}
      {maps.length ? <MapTable maps={shown.maps} /> : <EmptyState title="No similar maps in the pool">No map has the same approach rate, a similar BPM and star rating and the same patterns.</EmptyState>}
    </Card>
  );
}

const KINDS: Record<string, string> = { streams: "streams", bursts: "bursts", jumps: "jumps", sliders: "sliders" };
/** "streams and jumps" */
function kindText(kind: string[]): string {
  const words = kind.map((k) => KINDS[k] ?? k);
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0];
}

/** The map in the box: its slot, name, difficulty, image and numbers with the slot's mod, and an X that empties it. */
function ChosenMap({ row, onClear }: { row: PoolRow; onClear: () => void }) {
  const d = row.map.difficulties[row.diff];
  const n = numbersWith(row.slot, d);
  const image = imageUrl(d);
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <div className="pool-train__map">
      <div className="pool-train__top">
        <div className="pool-train__info">
          <span className={cx("pool-train__slot", row.slot && `slot--${slotParts(row.slot).mod.toLowerCase()}`)}>
            {row.slot ? slotName(row.slot) : "No slot yet"}
          </span>
          <div className="pool-train__name">{mapName(row.map)}</div>
          <div className="pool-train__diff">{d.name}</div>
        </div>
        {image && broken !== image ? (
          <img className="pool-train__image" src={image} alt="" onError={() => setBroken(image)} />
        ) : (
          <div className="pool-train__image pool-train__image--none" aria-hidden="true">
            <IconMusic width={28} height={28} />
          </div>
        )}
        <Button variant="ghost" icon aria-label="Take this map out of the box" onClick={onClear}>
          <IconX />
        </Button>
      </div>
      <dl className="pool-train__numbers">
        <div><dt>SR</dt><dd>{n.stars === null ? "—" : `${n.stars.toFixed(2)} ★`}</dd></div>
        <div><dt>BPM</dt><dd>{Math.round(n.bpm)}</dd></div>
        <div><dt>AR</dt><dd>{n.ar.toFixed(1)}</dd></div>
        <div><dt>Length</dt><dd>{mmss(n.length)}</dd></div>
      </dl>
    </div>
  );
}
