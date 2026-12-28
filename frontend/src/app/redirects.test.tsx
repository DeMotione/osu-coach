import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OldPlayGoalsPage, OldSkillsPage, StartPage } from "./redirects";

const q = vi.hoisted(() => ({ status: {} as Record<string, unknown> }));
vi.mock("../api/queries", () => ({ useAnalysisStatus: () => q.status }));

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}
const opened = (url: string) => {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route index element={<StartPage />} />
        <Route path="skills" element={<OldSkillsPage />} />
        <Route path="play-goals" element={<OldPlayGoalsPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
  return screen.queryByTestId("where")?.textContent ?? null;
};

beforeEach(() => {
  q.status = { isPending: false, data: { profile_replays: null, snapshot_at: null } };
});

describe("where the app opens", () => {
  it("opens Replays until replays were analysed", () => expect(opened("/")).toBe("/replays"));
  it("opens Overview once they were", () => {
    q.status = { isPending: false, data: { profile_replays: 12, snapshot_at: null } };
    expect(opened("/")).toBe("/overview");
  });
  it("opens Overview on the last analysis' snapshot", () => {
    q.status = { isPending: false, data: { profile_replays: null, snapshot_at: "2026-12-26T10:00:00Z" } };
    expect(opened("/")).toBe("/overview");
  });
  it("waits until it knows", () => {
    q.status = { isPending: true };
    expect(opened("/")).toBeNull();
  });
});

describe("old addresses", () => {
  it.each([
    ["/skills", "/goals"],
    ["/skills?tab=playlist", "/practice"],
    ["/skills?tab=playlist&skill=speed&focus=bpm%3A120-130", "/practice?skill=speed&focus=bpm%3A120-130"],
    ["/play-goals", "/practice?tab=fc"],
    ["/play-goals?tab=farm", "/practice?tab=farm"],
    ["/play-goals?tab=fc&path=C%3A%5Ca.osr&client=lazer&mods=HD", "/practice?tab=fc&path=C%3A%5Ca.osr&client=lazer&mods=HD"],
  ])("%s leads to %s", (from, target) => expect(opened(from)).toBe(target));
});
