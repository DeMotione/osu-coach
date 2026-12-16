import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import MapPoolPracticePage from "./MapPoolPracticePage";

const drop = (target: Element, files: File[]) => fireEvent.drop(target, { dataTransfer: { files } });

it("shows the saved pools and the drop area, with no saved pools yet", () => {
  render(<MapPoolPracticePage />);
  expect(screen.getByRole("heading", { name: "Map Pools" })).toBeTruthy();
  expect(screen.getByText("No saved map pools yet.")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Add your map pool" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose files" })).toBeTruthy();
});

it("hides the upload view once .osu or .osz files are dropped", () => {
  render(<MapPoolPracticePage />);
  drop(screen.getByText("Drop your map pool here").closest(".dropzone")!, [new File(["x"], "pool.osz")]);
  expect(screen.queryByText("Add your map pool")).toBeNull();
  expect(screen.queryByText("Map Pools")).toBeNull();
});

it("goes back to the upload view with Back", () => {
  render(<MapPoolPracticePage />);
  drop(screen.getByText("Drop your map pool here").closest(".dropzone")!, [new File(["x"], "map.osu")]);
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByText("Add your map pool")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
});

it("has no Back button on the upload view", () => {
  render(<MapPoolPracticePage />);
  expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
});

it("stays on the upload view when only other files are dropped", () => {
  render(<MapPoolPracticePage />);
  drop(screen.getByText("Drop your map pool here").closest(".dropzone")!, [new File(["x"], "notes.txt")]);
  expect(screen.getByText("Add your map pool")).toBeTruthy();
});
