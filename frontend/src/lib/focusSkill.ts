/** The skill in focus: chosen on the Overview, opened with on Progress. Kept until the app is closed or reloaded. */
import { useSyncExternalStore } from "react";

let focus: string | null = null;
const listeners = new Set<() => void>();

export function setFocusSkill(key: string | null) {
  focus = key;
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** Null until one is chosen: then the page starts with the weakest. */
export const useFocusSkill = () => useSyncExternalStore(subscribe, () => focus);
