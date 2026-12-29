/** The dialog every dialog of the app is. */
import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";

import { cx } from "../../lib/cx";
import { useModal } from "../../lib/dialog";
import { IconX } from "../icons";
import { Button } from "./Button";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// ------------------------------------------------------------------ dialogs
/**
 * A dialog over the app (a modal): its title and a close button, a body that scrolls, and its buttons at the foot.
 * Esc, the close button and ``onClose`` close it. ``closeButton={false}``: no close button in the head (a question
 * answered by its own buttons, Cancel among them). ``keepFocus``: Tab and Shift+Tab go round its own buttons only,
 * never out to the browser.
 */
export function Dialog({ title, onClose, foot, children, className, closeButton = true, keepFocus = false }: {
  title: ReactNode;
  onClose: () => void;
  /** the dialog's buttons: Cancel, then its action */
  foot?: ReactNode;
  children: ReactNode;
  className?: string;
  closeButton?: boolean;
  keepFocus?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useModal(ref);
  const onKeyDown = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (!keepFocus || e.key !== "Tab" || !ref.current) return;
    const items = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const at = document.activeElement;
    if (e.shiftKey && (at === first || !ref.current.contains(at))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (at === last || !ref.current.contains(at))) {
      e.preventDefault();
      first.focus();
    }
  };
  return (
    <dialog ref={ref} className={cx("dialog", className)} aria-labelledby={`${id}-title`} onClose={onClose} onKeyDown={onKeyDown}>
      <div className="dialog__head">
        <h2 id={`${id}-title`} className="card__title">{title}</h2>
        {closeButton && (
          <Button variant="ghost" size="sm" aria-label="Close" onClick={onClose}>
            <IconX />
          </Button>
        )}
      </div>
      <div className="dialog__body">{children}</div>
      {foot && <div className="dialog__foot">{foot}</div>}
    </dialog>
  );
}
