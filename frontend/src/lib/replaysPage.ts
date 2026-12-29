/** The sentences of the Replays page. */
import type { Schemas } from "../api/client";
import { int } from "./format";

/** One spelling of a folder's path, to compare it with what the scan read. */
const plain = (path: string) => path.replace(/[\\/]+/g, "/").replace(/\/$/, "").toLowerCase();

export const sameFolder = (a: string, b: string): boolean => plain(a) === plain(b);

/** "In osu!lazer and your folder": what the last scan read (an install's source is "osu!lazer – its folder"). */
export function foundIn(library: Pick<Schemas["LibraryOut"], "mode" | "sources" | "files">): string {
  if (library.mode === "files") return "Only in the files you added";
  const install = (s: string) => /^(osu!(?:lazer|stable)) – /.exec(s)?.[1];
  const installs = [...new Set(library.sources.flatMap((s) => install(s) ?? []))];
  const folders = library.sources.filter((s) => !install(s)).length;
  const parts = [...installs, folders === 1 ? "your folder" : folders ? `your ${int(folders)} folders` : "", library.files.length ? "your files" : ""].filter(Boolean);
  if (!parts.length) return "Nowhere yet";
  return `In ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0]}`;
}

/** ", scanned just now", ", scanned 5 minutes ago"; nothing when it isn't known or long past. */
export function scannedWhen(finished: string | null | undefined, now: number): string {
  const at = finished ? Date.parse(finished) : NaN;
  if (Number.isNaN(at)) return "";
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 2) return ", scanned just now";
  return minutes < 60 ? `, scanned ${minutes} minutes ago` : "";
}

/** What the analysis does with the replays chosen: "499 replays of you will be analysed, 464 are already done, …". */
export function sentence(
  sel: Pick<Schemas["SelectionOut"], "replays" | "already_analysed" | "missing_maps" | "left_out" | "left_out_total">,
  online: boolean,
  who: string,
): string {
  const many = (n: number, one: string, more: string) => `${int(n)} ${n === 1 ? one : more}`;
  const parts = [`${many(sel.replays, "replay", "replays")} of ${who} will be analysed`];
  if (sel.already_analysed) parts.push(sel.already_analysed === sel.replays ? "all are already done" : many(sel.already_analysed, "is already done", "are already done"));
  if (sel.missing_maps)
    parts.push(online ? many(sel.missing_maps, "beatmap will be downloaded", "beatmaps will be downloaded") : `${many(sel.missing_maps, "beatmap is", "beatmaps are")} missing (downloading is off in Settings)`);
  const told = sel.left_out.reduce((n, r) => n + r.count, 0);
  if (sel.left_out_total) {
    const why = sel.left_out.map((r) => (sel.left_out.length > 1 ? `${int(r.count)} ${r.label}` : r.label)).join(" and ");
    parts.push(`${many(sel.left_out_total, "is", "are")} left out for ${why}${sel.left_out_total > told ? " and more" : ""}`);
  }
  return `${parts.join(", ")}.`;
}
