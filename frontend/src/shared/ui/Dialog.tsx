/** The dialog every dialog of the app is. */
import { useId, useRef, type ReactNode } from "react";

import { cx } from "../../lib/cx";
import { useModal } from "../../lib/dialog";
import { IconX } from "../icons";
import { Button } from "./Button";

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
