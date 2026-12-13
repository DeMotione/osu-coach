import { useId, useRef, type ReactNode } from "react";

import { useModal } from "../../lib/dialog";
import { AnalysingArt } from "./AnalysingArt";

/**
 * Covers the app while long work runs that the pages wait for (an analysis, the skills recalculated, a playlist being
 * made): what is going on, under the art, and its progress (``children``). Esc doesn't close it: it closes when the
 * work ends (``open`` false). The same dialog as every other (#165), with a stronger blur behind it.
 */
export function Cover({ open, title, text, children }: {
  open: boolean;
  title: ReactNode;
  text: ReactNode;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useModal(ref, open);
  return (
    <dialog
      ref={ref}
      className="dialog dialog--cover"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onCancel={(e) => e.preventDefault() /* Esc: the work goes on, so does this screen */}
    >
      {open && (
        <div className="cover">
          <AnalysingArt />
          <h2 id={`${id}-title`} className="cover__title">{title}</h2>
          <p id={`${id}-text`} className="cover__text">{text}</p>
          {children}
        </div>
      )}
    </dialog>
  );
}
