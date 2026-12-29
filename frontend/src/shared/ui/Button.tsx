/** Buttons: one look for every button, and the toggle every on/off choice is. */
import { type AnchorHTMLAttributes, type ButtonHTMLAttributes, type Ref, useRef } from "react";
import { Link, type LinkProps } from "react-router";

import { cx } from "../../lib/cx";

// ------------------------------------------------------------------ buttons
export interface ButtonLook {
  /** primary: the page's main action, one at a time; white: its second one, next to it; ghost: a quiet one (close, an
   * icon in a row); none: every other button */
  variant?: "primary" | "white" | "ghost";
  size?: "sm" | "lg";
  /** square, holding only an icon: give it an aria-label */
  icon?: boolean;
  /** it deletes or removes something */
  danger?: boolean;
}

/** The classes of a button that looks so (``className`` added). */
function buttonClass({ variant, size, icon, danger }: ButtonLook = {}, className?: string): string {
  return cx("btn", variant && `btn--${variant}`, size && `btn--${size}`, icon && "btn--icon", danger && "btn--danger", className);
}

type ButtonProps = ButtonLook & ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> };

/** A button: every one in the app (#165). ``type`` is "button" unless it submits a form. */
export function Button({ variant, size, icon, danger, className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass({ variant, size, icon, danger }, className)} {...rest} />;
}

/** A button that opens the file picker and hands over the file picked (``accept``: its types, e.g. ".osk"), or with
 * ``onFiles`` every file picked. */
export function FileButton({ accept, onFile, onFiles, ...rest }: Omit<ButtonProps, "onClick" | "type"> & {
  accept: string;
  onFile?: (file: File) => void;
  onFiles?: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button {...rest} onClick={() => input.current?.click()} />
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={!!onFiles}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile?.(file);
          if (file) onFiles?.(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </>
  );
}

/** A link to a page of the app that looks like a button. */
export function ButtonLink({ variant, size, icon, danger, className, ...rest }: ButtonLook & LinkProps) {
  return <Link className={buttonClass({ variant, size, icon, danger }, className)} {...rest} />;
}

/** A link out of the app (a map's page, the API reference) that looks like a button: opens in a new tab. */
export function ButtonAnchor({ variant, size, icon, danger, className, ...rest }: ButtonLook & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a className={buttonClass({ variant, size, icon, danger }, className)} target="_blank" rel="noreferrer noopener" {...rest} />;
}

/** A button that is on or off: one choice of several that can be on together (a mod, a speed, a skill, a deadline).
 * Every one shows "on" the same way; ``className`` gives its size and what it holds. */
export function Toggle({ pressed, className, ...rest }: { pressed: boolean } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "aria-pressed">) {
  return <button type="button" aria-pressed={pressed} className={cx("toggle", className)} {...rest} />;
}
