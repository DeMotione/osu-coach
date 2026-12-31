/**
 * Behaviour: when osu! coach starts and my SayoDevice, tablet area or osu! sensitivity isn't what Gear says, it shows me
 * both and asks; it changes nothing by itself. A failing test here means the app broke a rule: fix the code, not the test
 * (see "Behaviour tests" in AGENTS.md).
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CheckDevices, DevicesAtStart } from "../components/DeviceCheck";

const q = vi.hoisted(() => ({ sources: [] as object[], kept: [] as object[], saved: [] as Record<string, unknown>[], refuse: "" }));

vi.mock("../api/client", () => ({
  api: {
    GET: () => Promise.resolve({ sources: q.sources }),
    POST: (_path: string, { body }: { body: object }) => {
      q.kept.push(body);
      return Promise.resolve({ sources: [] });
    },
  },
  unwrap: (x: unknown) => x,
}));
vi.mock("../api/queries", () => ({
  useSetup: () => ({ data: { keyboard: "sayo", sayo_trigger_mm: 0.25, area_w_mm: 60, handedness: "left" } }),
  useSaveSetup: () => ({
    mutateAsync: (body: Record<string, unknown>) => {
      if (q.refuse) return Promise.reject(new Error(q.refuse));
      q.saved.push(body);
      return Promise.resolve(body);
    },
  }),
}));

const KEYS = {
  part: "keys", name: "SayoDevice O3C", state: "different", note: null, ask: true,
  differences: [{ label: "Trigger", gear: "0.25 mm", device: "0.4 mm" }], values: { sayo_trigger_mm: 0.4 },
};
const TABLET = {
  part: "tablet", name: "osu!lazer", state: "different", note: null, ask: true,
  differences: [{ label: "Area width", gear: "60 mm", device: "56 mm" }], values: { area_w_mm: 56 },
};
const same = (s: object) => ({ ...s, state: "same", ask: false, differences: [] });

const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(3000)));
const press = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
};

beforeEach(() => {
  Object.assign(q, { sources: [], kept: [], saved: [], refuse: "" });
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("When osu! coach starts", () => {
  it("shows what differs, in Gear and on my device, and changes nothing until I choose", async () => {
    q.sources = [KEYS, same(TABLET)];
    render(<DevicesAtStart />);
    await settle();
    const dialog = screen.getByRole("dialog", { name: "Your devices don't match Gear" });
    expect(within(dialog).getByRole("row", { name: /Trigger.*0\.25 mm.*0\.4 mm/ })).toBeInTheDocument();
    expect(within(dialog).queryByText("osu!lazer")).toBeNull(); // it agrees: nothing to say
    expect(q.saved).toEqual([]);
    await press("Update Gear");
    expect(q.saved).toEqual([{ keyboard: "sayo", sayo_trigger_mm: 0.4, area_w_mm: 60, handedness: "left" }]);
    expect(q.kept).toEqual([]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says nothing when all is the same, when a device can't be read, or when I chose to keep Gear before", async () => {
    q.sources = [same(KEYS), { ...TABLET, ask: false }, { ...KEYS, state: "unreadable", ask: false, note: "No answer." }];
    render(<DevicesAtStart />);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lets me keep Gear, and take one device's values without the other's", async () => {
    q.sources = [KEYS, TABLET];
    const first = render(<DevicesAtStart />);
    await settle();
    await press("Keep Gear as it is");
    expect(q.saved).toEqual([]);
    expect(q.kept).toEqual([{ parts: ["keys", "tablet"] }]);
    first.unmount();

    q.kept = [];
    render(<DevicesAtStart />);
    await settle();
    fireEvent.click(screen.getByRole("checkbox", { name: "Update Gear from osu!lazer" }));
    await press("Update Gear");
    expect(q.saved).toEqual([expect.objectContaining({ sayo_trigger_mm: 0.4, area_w_mm: 60 })]);
    expect(q.kept).toEqual([{ parts: ["tablet"] }]);
  });

  it("only closed, asks again next time; values Gear refuses leave the window open and say why", async () => {
    q.sources = [KEYS];
    render(<DevicesAtStart />);
    await settle();
    q.refuse = "Release can't be deeper than Trigger.";
    await press("Update Gear");
    expect(screen.getByRole("dialog")).toHaveTextContent("Gear wasn't updated: Release can't be deeper than Trigger.");
    await press("Close");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(q.kept).toEqual([]);
  });
});

describe("Check my devices, on Gear", () => {
  it("shows every device, also those that agree or can't be read, and fills Gear in", async () => {
    const use = vi.fn();
    q.sources = [KEYS, same(TABLET)];
    render(<CheckDevices onUse={use} />);
    await press("Check my devices");
    const dialog = screen.getByRole("dialog", { name: "Your devices" });
    expect(within(dialog).getByRole("region", { name: "osu!lazer" })).toHaveTextContent("The same as in Gear.");
    await press("Update Gear");
    expect(use).toHaveBeenCalledExactlyOnceWith("keys", { sayo_trigger_mm: 0.4 });
  });

  it("says so when nothing was found", async () => {
    render(<CheckDevices onUse={vi.fn()} />);
    await press("Check my devices");
    expect(screen.getByRole("dialog")).toHaveTextContent("No SayoDevice, tablet area or osu! sensitivity was found on this computer.");
  });
});
