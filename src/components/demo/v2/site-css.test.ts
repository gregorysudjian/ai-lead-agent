import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/components/demo/v2/site.css"), "utf8");

describe("demo button colours", () => {
  it("lets a button keep its own text colour", () => {
    // Buttons are links. A `.dx a` colour rule outranks `.dx-btn`, which once
    // put dark ink on a dark accent in every demo: the palette test passed,
    // because the tested colour never reached the page.
    expect(css).toMatch(/\.dx-btn \{[^}]*color: var\(--dx-on-accent\)/);
    expect(css).not.toMatch(/^\s*\.dx a\s*\{[^}]*color:/m);
  });
});
