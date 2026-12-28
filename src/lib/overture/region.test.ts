import { describe, expect, it } from "vitest";

import { overtureRegionCodes, overtureRegionCondition } from "./region";

describe("Overture region codes", () => {
  it("accepts the bare code and the ISO 3166-2 code", () => {
    // One release file contains both, so matching either alone loses places.
    expect(overtureRegionCodes("CA", "QC")).toEqual(["QC", "CA-QC"]);
    expect(overtureRegionCodes("US", "TX")).toEqual(["TX", "US-TX"]);
  });

  it("keeps the country in the condition", () => {
    expect(overtureRegionCondition("CA", "QC")).toBe(
      "addresses[1].country = 'CA' AND addresses[1].region IN ('QC', 'CA-QC')",
    );
  });

  it("refuses anything that is not a plain code", () => {
    for (const [country, region] of [["CA", "Q'C"], ["C'A", "QC"], ["", "QC"], ["CA", ""], ["ca", "qc"]]) {
      expect(() => overtureRegionCondition(country, region)).toThrow(/Unusable region code/);
    }
  });
});
