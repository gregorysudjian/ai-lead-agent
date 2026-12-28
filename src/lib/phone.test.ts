import { describe, expect, it } from "vitest";

import { formatPhone, phoneHref } from "./phone";

describe("formatPhone", () => {
  it.each([
    // Both spellings Overture actually uses for Montreal numbers.
    ["+15145550144", "(514) 555-0144"],
    ["5145550145", "(514) 555-0145"],
    ["+1 438-555-0146", "(438) 555-0146"],
    ["(514) 555-0100", "(514) 555-0100"],
    ["1-514-555-0100", "(514) 555-0100"],
  ])("formats %j as %j", (raw, expected) => {
    expect(formatPhone(raw)).toBe(expected);
  });

  it.each([
    ["+33 1 42 68 53 00"],
    ["514-555-0100 ext. 22"],
    ["514 555 0100 / 514 555 0199"],
    ["911"],
  ])("leaves %j exactly as given rather than guessing", (raw) => {
    expect(formatPhone(raw)).toBe(raw);
  });
});

describe("phoneHref", () => {
  it("dials a plain North American number in E.164", () => {
    expect(phoneHref("5145550145")).toBe("tel:+15145550145");
    expect(phoneHref("+15145550144")).toBe("tel:+15145550144");
  });

  it("offers no link for a number it cannot read with confidence", () => {
    expect(phoneHref("514-555-0100 ext. 22")).toBeNull();
    expect(phoneHref("+33 1 42 68 53 00")).toBeNull();
  });
});
