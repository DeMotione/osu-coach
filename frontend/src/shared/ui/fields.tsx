/** Controls: text and number fields, drop-downs, checkboxes, switches, choices, tabs, files. */
import { useId, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

import { cx } from "../../lib/cx";
import { int } from "../../lib/format";
import { IconUpload } from "../icons";
import { Button, Toggle } from "./Button";
import { Hint } from "./Hint";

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
  /** a line under the label (``look="tiles"``) */
  note?: ReactNode;
  /** its name for a screen reader, when ``label`` isn't plain words (``look="tiles"``) */
  name?: string;
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  block = false,
  size,
  look,
}: {
  options: Option<T>[];
  value: T | null; // null: none chosen yet
  onChange: (v: T) => void;
  label: string;
  block?: boolean;
  /** "sm": a compact one, for a toolbar */
  size?: "sm";
  /** "tiles": each choice a tile with its radio, its label and a ``note`` under it (a setting of the whole app) */
  look?: "tiles";
}) {
  const name = useId();
  const cls = ["segmented", block ? "segmented--block" : "", size ? `segmented--${size}` : "", look ? `segmented--${look}` : ""].filter(Boolean).join(" ");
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
            aria-label={look ? (o.name ?? (typeof o.label === "string" ? o.label : undefined)) : undefined}
            onChange={() => onChange(o.value)}
          />
          {look ? (
            <span className="segmented__words">
              <span className="segmented__label">{o.label}</span>
              {o.note && <span className="segmented__note">{o.note}</span>}
            </span>
          ) : (
            o.label
          )}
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

/**
 * Where files are dropped. Without ``action`` the whole area is a button that opens the file chooser; with it, the area
 * only takes drops and the chooser opens from a button labelled ``action``. ``size``: ``large``, the page's main drop
 * area (a bigger icon and title, a primary button), filling the height its container gives it; ``strip``, one line
 * (icon, text, button) under something already added; ``plain``, only its title in a dashed frame, beside
 * buttons that say what to add. ``onSkipped`` is told first, on every drop or choice, which
 * files don't match ``accept`` (none: an empty list); without it they are left out. ``busy``: the files are being read; nothing more is taken meanwhile.
 */
export function Dropzone({
  accept,
  multiple = true,
  onFiles,
  onSkipped,
  title,
  help,
  action,
  size,
  busy = false,
  className,
}: {
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  onSkipped?: (files: File[]) => void;
  title: ReactNode;
  help?: ReactNode;
  action?: ReactNode;
  size?: "large" | "strip" | "plain";
  busy?: boolean;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const exts = accept.split(",").map((s) => s.trim().toLowerCase());
  const matches = (f: File) => exts.some((x) => f.name.toLowerCase().endsWith(x));
  const take = (list: FileList | null) => {
    if (busy) return;
    const all = Array.from(list ?? []);
    const files = all.filter(matches);
    const skipped = all.filter((f) => !matches(f));
    onSkipped?.(skipped);
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };
  const choose = () => !busy && input.current?.click();
  const clickable = action
    ? {}
    : { role: "button", tabIndex: 0, onClick: choose, onKeyDown: (e: KeyboardEvent) => (e.key === "Enter" || e.key === " ") && choose() };
  const icon = size === "large" ? 44 : 22;
  return (
    <div
      className={cx("dropzone", over && "over", size && `dropzone--${size}`, action != null && "dropzone--static", className)}
      aria-busy={busy || undefined}
      {...clickable}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(!busy);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
    >
      {size !== "plain" && <IconUpload width={icon} height={icon} className="dropzone__icon" />}
      <span className="dropzone__title">
        {size === "plain" ? title : <strong>{title}</strong>}
        {size === "strip" && help && <> {help}</>}
      </span>
      {help && size !== "strip" && <span className="small">{help}</span>}
      {action && (
        <Button variant={size === "large" ? "primary" : undefined} size={size === "strip" ? "sm" : undefined} className="dropzone__action" onClick={choose} disabled={busy}>
          {action}
        </Button>
      )}
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          take(e.target.files);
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
