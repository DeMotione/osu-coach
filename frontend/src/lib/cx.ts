/** Class names joined, the falsy ones left out: ``cx("btn", primary && "btn--primary")``. */
export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ");
}
