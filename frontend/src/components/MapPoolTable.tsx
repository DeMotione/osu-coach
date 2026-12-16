/**
 * Map Pool Practice's table, "Maps in this pool" (map-pool-practice/SPEC.md, views 3 and 4): each map's numbers with
 * its slot's mod, the difficulty list and the slot picker. The pool's rules (swaps, the extra free slot, the sorting)
 * are in lib/mapPool.ts.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { cx } from "../lib/cx";
import { mapName, mmss, numbersWith, pickDifficulty, pickSlot, removeRow, slotGroups, slotName, slotParts, type PoolRow, type Slot } from "../lib/mapPool";
import { Button, IconChevronDown, IconGrip, IconX } from "../shared";

type Open = { id: number; kind: "diff" | "slot" } | null;

/** The drag data of a table row going to the Map to Train box: the row's id. */
export const ROW_DRAG_TYPE = "application/x-osu-coach-pool-row";

const modClass = (slot: Slot | null) => (slot ? `slot--${slotParts(slot).mod.toLowerCase()}` : null);
const starsText = (stars: number | null) => (stars === null ? "—" : `${stars.toFixed(2)} ★`);

export function MapPoolTable({ rows, onChange, trainId = null, onTrain, onDragRow }: {
  rows: PoolRow[];
  onChange: (rows: PoolRow[]) => void;
  /** the row in the Map to Train box: tinted */
  trainId?: number | null;
  /** the six dots clicked (the same as dragging the row into the box) */
  onTrain?: (id: number) => void;
  /** a row is being dragged (null: not any more) */
  onDragRow?: (id: number | null) => void;
}) {
  const [open, setOpen] = useState<Open>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const close = () => setOpen(null);
  const toggle = (id: number, kind: "diff" | "slot") => setOpen((o) => (o?.id === id && o.kind === kind ? null : { id, kind }));
  const groups = slotGroups(rows);

  return (
    <table className="table pool-table">
      <colgroup>
        {["map", "sr", "bpm", "ar", "length", "diff", "slot", "remove"].map((c) => (
          <col key={c} className={`pool-table__col-${c}`} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <th scope="col">Map</th>
          <th scope="col" className="center">SR</th>
          <th scope="col" className="center pool-table__opt">BPM</th>
          <th scope="col" className="center pool-table__opt">AR</th>
          <th scope="col" className="center pool-table__opt">Length</th>
          <th scope="col" className="center">Difficulty</th>
          <th scope="col" className="center">Slot</th>
          <th scope="col" className="center">Remove</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => {
          const name = mapName(row.map);
          const diff = row.map.difficulties[row.diff];
          const n = numbersWith(row.slot, diff);
          const diffOpen = open?.id === row.id && open.kind === "diff";
          const slotOpen = open?.id === row.id && open.kind === "slot";
          return (
            <tr
              key={row.id}
              className={cx(trainId === row.id && "pool-table__row--train", dragging === row.id && "pool-table__row--dragged")}
              draggable={!!onTrain}
              onDragStart={(e) => {
                e.dataTransfer.setData(ROW_DRAG_TYPE, String(row.id));
                e.dataTransfer.setData("text/plain", name);
                e.dataTransfer.effectAllowed = "copy";
                close();
                // the row changes a moment later: changing it inside dragstart makes browsers cancel the drag
                setTimeout(() => {
                  setDragging(row.id);
                  onDragRow?.(row.id);
                }, 0);
              }}
              onDragEnd={() => {
                setDragging(null);
                onDragRow?.(null);
              }}
            >
              <td className="pool-table__map">
                <div className="pool-table__name">
                  {onTrain ? (
                    <button
                      type="button"
                      className="pool-table__grip"
                      aria-label={`Train ${name}`}
                      title="Drag to the Map to Train box, or click to send it there"
                      onClick={() => onTrain(row.id)}
                    >
                      <IconGrip width={16} height={20} />
                    </button>
                  ) : (
                    <span className="pool-table__grip" aria-hidden="true">
                      <IconGrip width={16} height={20} />
                    </span>
                  )}
                  <span>{name}</span>
                </div>
              </td>
              <td className="center">{starsText(n.stars)}</td>
              <td className="center pool-table__opt">{Math.round(n.bpm)}</td>
              <td className="center pool-table__opt">{n.ar.toFixed(1)}</td>
              <td className="center pool-table__opt">{mmss(n.length)}</td>
              <td className="pool-table__cell">
                {row.map.difficulties.length === 1 ? (
                  <div className="pool-table__diff-name">{diff.name}</div>
                ) : (
                  <>
                    <button
                      type="button"
                      className="pool-pick"
                      aria-haspopup="dialog"
                      aria-expanded={diffOpen}
                      aria-label={`Difficulty ${diff.name} for ${name}`}
                      title={diff.name}
                      onClick={() => toggle(row.id, "diff")}
                    >
                      <span className="pool-pick__text">{diff.name}</span>
                      <IconChevronDown width={15} height={15} />
                    </button>
                    {diffOpen && (
                      <Popover label="Pick a difficulty" up={i >= 4 && i >= rows.length - 4} side="left" onClose={close}>
                        {row.map.difficulties.map((d, j) => (
                          <button
                            key={d.md5}
                            type="button"
                            className="pool-option"
                            aria-pressed={j === row.diff}
                            data-autofocus={j === row.diff || undefined}
                            onClick={() => {
                              onChange(pickDifficulty(rows, row.id, j));
                              close();
                            }}
                          >
                            <span className="pool-option__name">{d.name}</span>
                            <span className="pool-option__stars">{starsText(numbersWith(row.slot, d).stars)}</span>
                          </button>
                        ))}
                      </Popover>
                    )}
                  </>
                )}
              </td>
              <td className="pool-table__cell">
                <button
                  type="button"
                  className={cx("pool-pick", "pool-pick--slot", modClass(row.slot))}
                  aria-haspopup="dialog"
                  aria-expanded={slotOpen}
                  aria-label={`${row.slot ? `Slot ${slotName(row.slot)}` : "Pick a slot"} for ${name}`}
                  onClick={() => toggle(row.id, "slot")}
                >
                  <span>{row.slot ? slotName(row.slot) : "Pick a slot"}</span>
                  <IconChevronDown width={15} height={15} />
                </button>
                {slotOpen && (
                  <Popover label="Pick a slot" up={i >= 6 && i >= rows.length - 5} side="right" wide onClose={close}>
                    {groups.map(({ mod, slots }) => (
                      <div key={mod.id} className={cx("slot-picker__group", `slot--${mod.id.toLowerCase()}`)}>
                        <div className="slot-picker__mod">{mod.label}</div>
                        <div className="slot-picker__slots">
                          {slots.map((s) => {
                            const mine = row.slot === s.slot;
                            const taken = !!s.owner && !mine;
                            const hint = mine ? `${s.name}, picked` : taken ? `${s.name}, taken by ${mapName(s.owner!.map)}` : `${s.name}, free`;
                            return (
                              <button
                                key={s.slot}
                                type="button"
                                className={cx("slot-chip", mine && "slot-chip--mine", taken && "slot-chip--taken")}
                                aria-label={hint}
                                title={hint}
                                data-autofocus={mine || undefined}
                                onClick={() => {
                                  onChange(pickSlot(rows, row.id, s.slot));
                                  close();
                                }}
                              >
                                {s.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    <div className="slot-picker__foot">
                      <span>Dashed slots are taken. Pick one to swap the two maps.</span>
                      {row.slot && (
                        <Button
                          size="sm"
                          onClick={() => {
                            onChange(pickSlot(rows, row.id, null));
                            close();
                          }}
                        >
                          Clear slot
                        </Button>
                      )}
                    </div>
                  </Popover>
                )}
              </td>
              <td className="center">
                <Button variant="ghost" icon aria-label={`Remove ${name}`} onClick={() => onChange(removeRow(rows, row.id))}>
                  <IconX />
                </Button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * A panel opened from a button in a table cell, over the rows under (or, near the end of the table, above) it. A click
 * outside or Escape closes it, and the focus goes back to the button that opened it.
 */
function Popover({ label, up, side, wide = false, onClose, children }: {
  label: string;
  up: boolean;
  side: "left" | "right";
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = panel.current;
    const opener = el?.parentElement?.querySelector<HTMLElement>("[aria-expanded='true']");
    const first = el?.querySelector<HTMLElement>("[data-autofocus]") ?? el?.querySelector<HTMLElement>("button");
    first?.focus();
    return () => opener?.focus();
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    }
  };
  return (
    <>
      <button type="button" tabIndex={-1} className="pool-pop__backdrop" aria-label={`Close: ${label}`} onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-label={label}
        className={cx("pool-pop", up ? "pool-pop--up" : "pool-pop--down", `pool-pop--${side}`, wide && "pool-pop--wide")}
        onKeyDown={onKeyDown}
      >
        {children}
      </div>
    </>
  );
}
