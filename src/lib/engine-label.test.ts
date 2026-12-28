import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { engineLabel } from "./engine-label";

describe("engineLabel", () => {
  it("calls the rule-based engine what it is, never mock or AI", () => {
    expect(engineLabel("mock")).toBe("Rule-based");
  });

  it("names Claude only for work Claude did", () => {
    expect(engineLabel("anthropic")).toBe("Claude (Anthropic)");
  });

  it("shows an unknown name as it is", () => {
    expect(engineLabel("something-new")).toBe("something-new");
  });
});

describe("pages and components", () => {
  const files = ["src/app", "src/components"].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
      .map((file) => path.join(dir, file)),
  );

  it("never print a stored engine name without its label", () => {
    expect(files.length).toBeGreaterThan(20);
    // Labelled uses are removed first; comparisons and props are not display.
    const labelled = /engineLabel\([\w.]+\)/g;
    const raw = /\b(?:generator|configuredProvider|analysis\.provider)\.name\b(?!\s*===|,)/;
    const offenders = files.filter((file) => raw.test(readFileSync(file, "utf8").replace(labelled, "")));
    expect(offenders).toEqual([]);
  });
});
