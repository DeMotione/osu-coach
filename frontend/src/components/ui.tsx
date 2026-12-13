import {
  Children,
  useId,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Link, type LinkProps } from "react-router";

import { cx } from "../lib/cx";
import { useModal } from "../lib/dialog";
import { int } from "../lib/format";
import { IconCheck, IconHelp, IconInfo, IconUpload, IconWarn, IconX } from "./icons";

// The app's shared building blocks (#165): look here first, and extend one (a prop, a variant) before writing another.
// They keep the class names the styles and the e2e tests know (.btn, .input, .card, …).

// ------------------------------------------------------------------ page structure
/** A page. Its title is a heading for screen readers only: the sidebar and the toolbar show which page this is. */
export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="page">
      <h1 className="visually-hidden">{title}</h1>
      {children}
    </div>
  );
}

interface CardProps {
  title?: ReactNode;
  /** What the card shows and how it is calculated: a "?" next to the title that shows it on hover / focus. */
  hint?: ReactNode;
  actions?: ReactNode;
  foot?: ReactNode;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

export function Card({ title, hint, actions, foot, children, className, style }: CardProps) {
  return (
    <section className={className ? `card ${className}` : "card"} style={style}>
      {(title || actions) && (
        <div className="card__head">
          <div>
            {title && (
              <h2 className="card__title">
                {title}
                {hint && <Hint text={hint} />}
              </h2>
            )}
          </div>
          {actions && <div className="card__actions">{actions}</div>}
        </div>
      )}
      <div className="card__body">{children}</div>
      {foot && <div className="card__foot">{foot}</div>}
    </section>
  );
}

/** Two equal cards side by side (one column on narrow screens). Exactly two children, so no half row. */
export function Row({ children }: { children: [ReactNode, ReactNode] }) {
  return <div className="row">{children}</div>;
}

export type TileCount = 1 | 2 | 3 | 4 | 6 | 8;

/** Equal tiles; the count is one whose columns divide evenly at every width. */
export function Tiles({ n, children }: { n: TileCount; children: ReactNode }) {
  const count = Children.toArray(children).length;
  if (import.meta.env.DEV && count !== n) console.warn(`<Tiles n={${n}}> got ${count} tiles`);
  return <div className={`tiles tiles--${n}`}>{children}</div>;
}

export function Section({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <div className="section">
      {title && <h3 className="section__title">{title}</h3>}
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ values
/** A "?" with its explanation in a popover: the top layer, so no scroll area or dialog clips it. It opens above the icon, or below when there is no room.
 * With ``children`` those are the hover target instead of the "?" (e.g. a value that explains itself on hover). */
export function Hint({ text, children }: { text: ReactNode; children?: ReactNode }) {
  const icon = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const show = () => {
    const b = bubble.current;
    const r = icon.current?.getBoundingClientRect();
    if (!b || !r || typeof b.showPopover !== "function") return;
    if (!b.matches(":popover-open")) b.showPopover();
    const w = b.offsetWidth;
    const h = b.offsetHeight;
    const top = r.top - h - 8 >= 8 ? r.top - h - 8 : r.bottom + 8;
    b.style.top = `${top}px`;
    b.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8))}px`;
  };
  const hide = () => {
    const b = bubble.current;
    if (b?.matches(":popover-open")) b.hidePopover();
  };
  return (
    <span
      ref={icon}
      className={children ? "hint hint--inline" : "hint"}
      tabIndex={0}
      role="note"
      aria-label={!children && typeof text === "string" ? text : undefined}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children ?? <IconHelp />}
      <span ref={bubble} className="hint__bubble" popover="manual">{text}</span>
    </span>
  );
}

export function Delta({ value, text, invert = false }: { value: number | null | undefined; text: string; invert?: boolean }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const up = invert ? value < 0 : value > 0;
  const kind = value === 0 ? "flat" : up ? "up" : "down";
  return <span className={`delta delta--${kind}`}>{text}</span>;
}

interface StatProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  note?: ReactNode;
  /** Shown when the value itself is hovered or focused (e.g. which map a star rating comes from). */
  valueHint?: ReactNode;
}

export function Stat({ label, value, hint, note, valueHint }: StatProps) {
  return (
    <div className="stat">
      <div className="stat__label">
        <span>{label}</span>
        {hint && <Hint text={hint} />}
      </div>
      <div className="stat__value">{valueHint ? <Hint text={valueHint}>{value}</Hint> : value}</div>
      {note && <div className="stat__note">{note}</div>}
    </div>
  );
}

export function Badge({ tone, children }: { tone: "bad" | "warn" | "good" | "info" | "muted"; children: ReactNode }) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

export function Meter({ value, color }: { value: number; color: string }) {
  return (
    <div className="meter" aria-hidden="true">
      <span style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </div>
  );
}

export function Alert({ tone = "info", children }: { tone?: "info" | "good" | "warn" | "bad"; children: ReactNode }) {
  const Icon = tone === "good" ? IconCheck : tone === "info" ? IconInfo : IconWarn;
  return (
    <div className={`alert alert--${tone}`} role={tone === "bad" ? "alert" : "status"}>
      <Icon />
      <div className="alert__body">{children}</div>
    </div>
  );
}

export function Progress({ value, text, right }: { value: number | null | undefined; text?: ReactNode; right?: ReactNode }) {
  const known = value !== null && value !== undefined && Number.isFinite(value);
  return (
    <div className="progress">
      <div
        className={known ? "progress__bar" : "progress__bar indeterminate"}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? Math.round((value as number) * 100) : undefined}
      >
        <span className="progress__fill" style={{ width: `${known ? (value as number) * 100 : 35}%` }} />
      </div>
      {(text || right) && (
        <div className="progress__text">
          <span>{text}</span>
          {right && <span className="num">{right}</span>}
        </div>
      )}
    </div>
  );
}

/** A loading placeholder as tall as what it stands for (its height in px). */
export function Skeleton({ height, minHeight, className }: { height?: number; minHeight?: number; className?: string }) {
  return <div className={cx("skeleton", className)} style={{ height, minHeight }} />;
}

/** Work going on, next to the words that say what it is. */
export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

/**
 * Whether a change took: a line under the control that makes it. ``pending``: being applied (a spinner); ``good``: it
 * is (a tick); ``bad``: it isn't, or can't be (e.g. an invalid value); ``idle``: nothing to say yet but the text.
 */
export function ApplyStatus({ state = "idle", children }: { state?: "idle" | "pending" | "good" | "bad"; children: ReactNode }) {
  return (
    <p className={cx("apply-status", state === "good" && "apply-status--good", state === "bad" && "apply-status--bad")} role="status">
      {state === "pending" && <Spinner />}
      {state === "good" && <IconCheck />}
      {children}
    </p>
  );
}

// ------------------------------------------------------------------ buttons
export interface ButtonLook {
  /** primary: the card's or the page's main action, one at a time; ghost: a quiet one (close, cancel, an action in a
   * row); none: every other button */
  variant?: "primary" | "ghost";
  size?: "sm" | "lg";
  /** square, holding only an icon: give it an aria-label */
  icon?: boolean;
  /** as wide as its container */
  block?: boolean;
  /** it deletes or removes something */
  danger?: boolean;
}

/** The classes of a button that looks so (``className`` added). */
function buttonClass({ variant, size, icon, block, danger }: ButtonLook = {}, className?: string): string {
  return cx("btn", variant && `btn--${variant}`, size && `btn--${size}`, icon && "btn--icon", block && "btn--block", danger && "btn--danger", className);
}

type ButtonProps = ButtonLook & ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> };

/** A button: every one in the app (#165). ``type`` is "button" unless it submits a form. */
export function Button({ variant, size, icon, block, danger, className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass({ variant, size, icon, block, danger }, className)} {...rest} />;
}

/** A link to a page of the app that looks like a button. */
export function ButtonLink({ variant, size, icon, block, danger, className, ...rest }: ButtonLook & LinkProps) {
  return <Link className={buttonClass({ variant, size, icon, block, danger }, className)} {...rest} />;
}

/** A link out of the app (a map's page, the API reference) that looks like a button: opens in a new tab. */
export function ButtonAnchor({ variant, size, icon, block, danger, className, ...rest }: ButtonLook & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a className={buttonClass({ variant, size, icon, block, danger }, className)} target="_blank" rel="noreferrer noopener" {...rest} />;
}

/** A button that is on or off: one choice of several that can be on together (a mod, a speed, a skill, a deadline).
 * Every one shows "on" the same way; ``className`` gives its size and what it holds. */
export function Toggle({ pressed, className, ...rest }: { pressed: boolean } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "aria-pressed">) {
  return <button type="button" aria-pressed={pressed} className={cx("toggle", className)} {...rest} />;
}

// ------------------------------------------------------------------ dialogs
/**
 * A dialog over the app (a modal): its title and a close button, a body that scrolls, and its buttons at the foot.
 * Esc, the close button and ``onClose`` close it.
 */
export function Dialog({ title, onClose, foot, children, className }: {
  title: ReactNode;
  onClose: () => void;
  /** the dialog's buttons: Cancel, then its action */
  foot?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useModal(ref);
  return (
    <dialog ref={ref} className={cx("dialog", className)} aria-labelledby={`${id}-title`} onClose={onClose}>
      <div className="dialog__head">
        <h2 id={`${id}-title`} className="card__title">{title}</h2>
        <Button variant="ghost" size="sm" aria-label="Close" onClick={onClose}>
          <IconX />
        </Button>
      </div>
      <div className="dialog__body">{children}</div>
      {foot && <div className="dialog__foot">{foot}</div>}
    </dialog>
  );
}

// ------------------------------------------------------------------ controls
/** A text or number field. */
export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input className={cx("input", className)} {...rest} />;
}

/** A drop-down list. */
export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx("select", className)} {...rest} />;
}

/** A field of several lines (e.g. folders, one per line). */
export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx("textarea", className)} {...rest} />;
}

/**
 * A checkbox and what it says. ``boxed``: a row of a list of things to pick (osu! installs); otherwise inline, as one
 * option among others. A setting that is on or off is a {@link Switch}.
 */
export function Checkbox({ checked, onChange, disabled, boxed = false, children }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  boxed?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={boxed ? "check" : "check check--inline"}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="check__text">{children}</span>
    </label>
  );
}

export function Field({ label, hint, help, children }: { label: ReactNode; hint?: ReactNode; help?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field__label">
        {label}
        {hint && <Hint text={hint} />}
      </span>
      {children}
      {help && <span className="field__help">{help}</span>}
    </label>
  );
}

export interface Option<T> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  /** Shown when pointing at the option (e.g. why it is disabled). */
  title?: string;
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  block = false,
}: {
  options: Option<T>[];
  value: T | null; // null: none chosen yet
  onChange: (v: T) => void;
  label: string;
  block?: boolean;
}) {
  const name = useId();
  const cls = ["segmented", block ? "segmented--block" : ""].filter(Boolean).join(" ");
  return (
    <div className={cls} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label
          key={String(o.value)}
          className={`segmented__option${o.value === value ? " checked" : ""}${o.disabled ? " disabled" : ""}`}
          title={o.title}
        >
          <input
            type="radio"
            name={name}
            checked={o.value === value}
            disabled={o.disabled}
            onChange={() => onChange(o.value)}
          />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
  hint?: ReactNode;
}) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch__track" />
      <span>{label}</span>
      {hint && <Hint text={hint} />}
    </label>
  );
}

export function Pills<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string; color?: string }[];
  value: T[];
  onChange: (v: T[]) => void;
  label: string;
}) {
  return (
    <div className="pills" role="group" aria-label={label}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <Toggle
            key={o.value}
            className="pill"
            pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
          >
            {o.color && <span className="pill__dot" style={{ background: o.color }} />}
            {o.label}
          </Toggle>
        );
      })}
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          className="tab"
          aria-selected={t.value === value}
          onClick={() => onChange(t.value)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Dropzone({
  accept,
  multiple = true,
  onFiles,
  title,
  help,
}: {
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  title: ReactNode;
  help?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const exts = accept.split(",").map((s) => s.trim().toLowerCase());
  const keep = (files: FileList | null) =>
    Array.from(files ?? []).filter((f) => exts.some((x) => f.name.toLowerCase().endsWith(x)));
  return (
    <div
      className={over ? "dropzone over" : "dropzone"}
      role="button"
      tabIndex={0}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const files = keep(e.dataTransfer.files);
        if (files.length) onFiles(multiple ? files : files.slice(0, 1));
      }}
    >
      <IconUpload width={22} height={22} />
      <span>
        <strong>{title}</strong>
      </span>
      {help && <span className="small">{help}</span>}
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          const files = keep(e.target.files);
          if (files.length) onFiles(files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

/**
 * The files added with a {@link Dropzone}, as chips: only the first ``max`` by name and then how many more, so a big
 * drop of replays doesn't stretch the card.
 */
export function FileChips({ files, max = 15 }: { files: { id: string; name: string; path: string }[]; max?: number }) {
  if (!files.length) return null;
  const more = files.length - max;
  return (
    <div className="file-list">
      {files.slice(0, max).map((f) => (
        <span key={f.id} className="chip" title={f.path}>
          {f.name}
        </span>
      ))}
      {more > 0 && <span className="chip chip--more">and {int(more)} more</span>}
    </div>
  );
}
