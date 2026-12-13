/**
 * Behaviour: getting suggested maps into osu! ("Get these maps into osu!" on the Maps page, the Skills page's playlist
 * and Play Goals).
 * A failing test here means the app broke a rule: fix the code, not the test (see "Behaviour tests" in AGENTS.md).
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Schemas } from "../api/client";
import { ExportPanel } from "../components/ExportPanel";

vi.mock("../api/queries", () => ({
  useExportPreview: () => ({ data: undefined }),
  useMergeStable: () => ({ mutate: vi.fn(), isPending: false }),
  useMeta: () => ({ data: { lazer_found: true } }),
}));
vi.mock("../api/jobs", () => ({
  useJob: () => ({ job: undefined, running: false, error: null, run: vi.fn(), cancel: vi.fn(), dismiss: vi.fn() }),
}));

const map = { md5: "a", beatmapset_id: 1, artist: "A", title: "T", version: "V", mods: "NM", rate: 1, url: "https://osu.ppy.sh/b/1" } as Schemas["MapRow"];

describe("Getting the suggested maps into osu!", () => {
  it("offers no .txt map list: it was only a copy of the table on screen (#162, #163)", () => {
    for (const preferred of ["stable", "lazer"] as const) {
      const { unmount } = render(<ExportPanel maps={[map]} name="osu-coach: Jumps" preferred={preferred} title="Get these maps into osu!" sub="" />);
      expect(screen.queryByRole("button", { name: /map list|\.txt/i })).toBeNull();
      expect(screen.queryByText(/\.txt/)).toBeNull();
      unmount();
    }
  });
});
