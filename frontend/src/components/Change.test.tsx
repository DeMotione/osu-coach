import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Change } from "./Change";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);

describe("Change", () => {
  it("colours a change by whether it is better, not by its direction", () => {
    expect(html(<Change value={0.3} text="0.3" />)).toMatch(/change--better.*up /);
    expect(html(<Change value={-0.3} text="0.3" />)).toMatch(/change--worse.*down /);
    expect(html(<Change value={-0.3} text="0.3" lowerIsBetter />)).toMatch(/change--better.*down /);
    expect(html(<Change value={0.3} text="0.3" lowerIsBetter />)).toMatch(/change--worse.*up /);
  });

  it("shows no arrow for a change too small to call one", () => {
    const small = html(<Change value={0.01} text="0.0" small />);
    expect(small).toContain("change--flat");
    expect(small).not.toContain("<svg");
  });
});
