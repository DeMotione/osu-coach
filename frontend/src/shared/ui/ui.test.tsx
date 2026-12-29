import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FileChips } from "./fields";
import { BigAnswer } from "./BigAnswer";
import { Step, Steps } from "./Steps";
import { Stat } from "./values";

const files = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, name: `replay ${i + 1}.osr`, path: `/r/${i}.osr` }));

describe("FileChips", () => {
  it("names the first 15 files and counts the rest", () => {
    const { container } = render(<FileChips files={files(1250)} />);
    expect(container.querySelectorAll(".chip")).toHaveLength(16);
    expect(screen.getByText("replay 15.osr")).toBeInTheDocument();
    expect(screen.queryByText("replay 16.osr")).toBeNull();
    expect(screen.getByText("and 1,235 more")).toBeInTheDocument();
  });

  it("names every file when they fit", () => {
    const { container } = render(<FileChips files={files(15)} />);
    expect(container.querySelectorAll(".chip")).toHaveLength(15);
    expect(screen.queryByText(/more$/)).toBeNull();
  });

  it("shows nothing before files are added", () => {
    const { container } = render(<FileChips files={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("Stat", () => {
  it("explains its value on hover when given a valueHint (#99)", () => {
    const label = "kessoku band - Himitsu Kichi [It's Time To Take The Stage Again] +HDHR";
    const { container } = render(<Stat label="Hardest clean pass ★" value="8.82" valueHint={label} />);
    const target = container.querySelector(".stat__value .hint--inline");
    expect(target).not.toBeNull();
    expect(target).toHaveTextContent("8.82");
    expect(target?.querySelector(".hint__bubble")).toHaveTextContent(label);
  });

  it("shows a plain value without one", () => {
    const { container } = render(<Stat label="Plays" value="404" />);
    expect(container.querySelector(".stat__value .hint")).toBeNull();
  });
});

describe("Steps", () => {
  it("is a list of numbered steps, with a trail between them but none after the last", () => {
    const { container } = render(<Steps><Step n={1}>Warm-up</Step><Step n={2} last>Come back</Step></Steps>);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(container.querySelectorAll(".trail")).toHaveLength(1);
  });
});

describe("BigAnswer", () => {
  it("reads as one line, the number and its words", () => {
    render(<BigAnswer value="28 days" words="until your next goal" />);
    expect(screen.getByText(/until your next goal/).closest("p")).toHaveTextContent("28 days until your next goal");
  });
});
