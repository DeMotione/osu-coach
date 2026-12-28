import { useRef, useState } from "react";

import { dayLabel, monthGrid, monthLabel, monthOf, pickDay, rangeLabel, shiftMonth, WEEK, type Day, type DayRange } from "../../lib/dateRange";
import { useModal } from "../../lib/dialog";
import { isoDay } from "../../lib/format";
import { IconCalendar, IconChevronLeft, IconChevronRight, IconX } from "../icons";
import { Button } from "./Button";

/** "26 Dec 2026" */
const oneDay = (day: Day) => rangeLabel({ from: day, to: null });

/** A button naming the days chosen ("All dates" when none) that opens a calendar under it to pick the first and the last
 * day. Only the days in ``played`` (the days with plays) can be picked, or every day in ``span`` when those aren't
 * known; the calendar starts with the last of them. */
export function DateRangePicker({ value, onChange, played, span, label = "Dates" }: {
  value: DayRange | null;
  onChange: (range: DayRange | null) => void;
  played?: Set<Day>;
  span?: [Day, Day];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="date-range">
      <Button size="sm" className="date-range__button" aria-label={`${label}: ${value ? rangeLabel(value) : "all dates"}`}
        disabled={played ? !played.size : !span} onClick={() => setOpen(true)}>
        <IconCalendar /> <span>{value ? rangeLabel(value) : "All dates"}</span>
      </Button>
      {value && (
        <Button variant="ghost" size="sm" icon aria-label="All dates" title="All dates" onClick={() => onChange(null)}>
          <IconX />
        </Button>
      )}
      {open && (
        <RangeDialog value={value} played={played} span={span} onClose={() => setOpen(false)}
          onApply={(r) => { onChange(r); setOpen(false); }} />
      )}
    </div>
  );
}

/** A button naming the day chosen that opens the same calendar to pick one day, from ``min`` on (#164). */
export function DatePicker({ value, onChange, min, label }: {
  value: Day;
  onChange: (day: Day) => void;
  /** the first day that can be picked */
  min?: Day;
  /** what the day is, in the button's name and the calendar's header ("Deadline") */
  label: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="date-range">
      <Button size="sm" className="date-range__button" aria-label={`${label}: ${rangeLabel({ from: value, to: null })}`}
        onClick={() => setOpen(true)}>
        <IconCalendar /> <span>{rangeLabel({ from: value, to: null })}</span>
      </Button>
      {open && (
        <CalendarDialog title="Pick a day" ends={(r) => [[label, r ? dayLabel(r.from) : "–"]]}
          start={{ from: value, to: value }} month={monthOf(value)} can={(day) => !min || day >= min}
          earliest={min} pick={(_, day) => ({ from: day, to: day })}
          onClose={() => setOpen(false)} onApply={(r) => { onChange(r.from); setOpen(false); }} />
      )}
    </div>
  );
}

function RangeDialog({ value, played, span, onApply, onClose }: {
  value: DayRange | null;
  played?: Set<Day>;
  span?: [Day, Day];
  onApply: (range: DayRange) => void;
  onClose: () => void;
}) {
  const sorted = played ? [...played].sort() : (span ?? []);
  const [first, last] = [sorted[0] ?? isoDay(), sorted.at(-1) ?? isoDay()];
  return (
    <CalendarDialog title="Pick the first and the last day"
      ends={(r) => [["From", r ? oneDay(r.from) : "–"], ["To", r?.to ? oneDay(r.to) : "–"]]}
      // nothing picked yet: from the last day with plays, so one more click picks how far back to go
      start={value ?? (sorted.length ? { from: last, to: null } : null)}
      month={monthOf(value?.to ?? value?.from ?? last)}
      can={(day) => (played ? played.has(day) : day >= first && day <= last)} played={played}
      earliest={first} latest={last} pick={pickDay} onClose={onClose}
      onApply={(r) => onApply({ from: r.from, to: r.to ?? r.from })} />
  );
}

/** The calendar of both pickers: its header (``ends``: what is picked, by name), a month with the days that ``can`` be
 * picked, from the month of ``earliest`` to the one of ``latest`` (none: any later month), and Cancel / Apply. */
function CalendarDialog({ title, ends, start, month: startMonth, can, played, earliest, latest, pick, onApply, onClose }: {
  title: string;
  ends: (range: DayRange | null) => [string, string][];
  start: DayRange | null;
  month: [number, number];
  can: (day: Day) => boolean;
  played?: Set<Day>;
  earliest?: Day;
  latest?: Day;
  pick: (range: DayRange | null, day: Day) => DayRange;
  onApply: (range: DayRange) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [range, setRange] = useState<DayRange | null>(start);
  const [hover, setHover] = useState<Day | null>(null);
  const [[year, month], setMonth] = useState<[number, number]>(startMonth);
  // the months that can be shown, as YYYY-MM to compare
  const at = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, "0")}`;
  const [earlier, later] = [!earliest || at(year, month) > earliest.slice(0, 7), !latest || at(year, month) < latest.slice(0, 7)];

  useModal(ref);

  // while only the first day is picked, the range runs to the day under the pointer
  const end = range?.to ?? (range && hover ? hover : null);
  const [lo, hi] = range && end ? (end < range.from ? [end, range.from] : [range.from, end]) : [range?.from, range?.from];
  const days = monthGrid(year, month);
  const inMonth = (day: Day) => monthOf(day)[1] === month;
  const header = ends(range);

  return (
    // its close stays its own: it may open from another dialog (Add a goal), which closes on its own close event
    <dialog ref={ref} className="dialog calendar" aria-label={title} onClose={(e) => { e.stopPropagation(); onClose(); }}
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}>
      {/* a click on the dialog itself is one beside this */}
      <div className="calendar__body">
        <div className={header.length === 1 ? "calendar__ends calendar__ends--one" : "calendar__ends"}>
          {header.map(([name, day]) => (
            <div key={name}>
              <span>{name}</span>
              <strong>{day}</strong>
            </div>
          ))}
        </div>
        <div className="calendar__month">
          <button type="button" className="calendar__step" aria-label="Previous month" disabled={!earlier}
            onClick={() => setMonth(shiftMonth(year, month, -1))}>
            <IconChevronLeft />
          </button>
          <span aria-live="polite">{monthLabel(year, month)}</span>
          <button type="button" className="calendar__step" aria-label="Next month" disabled={!later}
            onClick={() => setMonth(shiftMonth(year, month, 1))}>
            <IconChevronRight />
          </button>
        </div>
        <div className="calendar__grid" onPointerLeave={() => setHover(null)}>
          {WEEK.map((w) => (
            <span key={w} className="calendar__weekday">{w}</span>
          ))}
          {days.map((day) => {
            const ends = day === lo || day === hi;
            const cls = [
              "calendar__day",
              inMonth(day) ? "" : "is-outside",
              lo && hi && lo !== hi && day >= lo && day <= hi ? "is-in" : "",
              ends ? "is-end" : "",
              played?.has(day) ? "has-plays" : "",
            ].filter(Boolean).join(" ");
            return (
              <button key={day} type="button" className={cls} disabled={!can(day)}
                aria-label={`${dayLabel(day)}${can(day) ? "" : played ? ", no plays" : ", out of range"}`} aria-pressed={day === range?.from || day === range?.to}
                onPointerEnter={() => setHover(day)} onClick={() => setRange(pick(range, day))}>
                <span>{Number(day.slice(8))}</span>
              </button>
            );
          })}
        </div>
        <div className="calendar__foot">
          <Button className="calendar__cancel" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!range} onClick={() => range && onApply(range)}>
            Apply
          </Button>
        </div>
      </div>
    </dialog>
  );
}
