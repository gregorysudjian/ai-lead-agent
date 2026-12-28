import { describe, expect, it } from "vitest";

import type { CatalogBusiness } from "../catalog/types";
import { isSocialProfileUrl } from "../social-hosts";
import { containsPhone, prepareForGuest, withoutPhone } from "./redact";

function business(provider: Partial<CatalogBusiness["provider"]> = {}): CatalogBusiness {
  return {
    id: "b1", municipality: "Montréal", location: null,
    firstSeenAt: "2026-01-01T00:00:00Z", lastSeenAt: "2026-01-01T00:00:00Z",
    firstSeenRelease: "2026-01-01.0", lastSeenRelease: "2026-01-01.0",
    leadId: "lead-secret",
    googleCheck: { verdict: "verified", placeId: "p", checkedAt: "2026-01-01T00:00:00Z" },
    provider: {
      externalId: "x", source: "overture", name: "Salon", category: "Hair salon", city: "Montréal",
      address: "1 rue A", phone: "+15145550123", website: null, rating: null, reviewCount: null,
      openingHours: null, fetchedAt: "2026-01-01T00:00:00Z", ...provider,
    },
  };
}

describe("finding phone numbers", () => {
  it.each(["514-555-0123", "(514) 555-0123", "+1 514 555 0123", "5145550123", "514.555.0123", "1-514-555-0123"])("finds %s", (text) => {
    expect(containsPhone(`Salon ${text}`)).toBe(true);
  });

  it.each(["4500 Rue Wellington", "101-1234 Boulevard René-Lévesque", "Salon 2000", "id=100063512345678"])("leaves %s alone", (text) => {
    expect(containsPhone(text)).toBe(false);
  });

  it("finds the business's own number however it is broken up", () => {
    expect(containsPhone("5/1/4/5/5/5/0/1/2/3", "+1 514-555-0123")).toBe(true);
  });
});

describe("a business prepared for a guest", () => {
  it("forgets that it is a lead", () => {
    expect(prepareForGuest(business()).leadId).toBeNull();
  });

  it("drops a number written into the name or address", () => {
    const { provider } = prepareForGuest(business({ name: "Le Salon Coiffure 514-555-0123", address: "1 rue A (514) 555-0199" }));
    expect(provider.name).toBe("Le Salon Coiffure");
    expect(provider.address).toBe("1 rue A");
  });

  it.each([
    ["http://www.5145550123.pj.ca", "http://www.pj.ca/"],
    ["https://514-555-0123.square.site/", "https://square.site/"],
    ["https://wa.me/15145550123", "https://wa.me/"],
    ["https://a.example.com/?tel=%2B1%20514%20555%200123", "https://a.example.com/"],
    ["5145550123.com", "Hidden in guest view"],
    ["tel:+15145550123", "Hidden in guest view"],
  ])("cleans the link %s", (website, expected) => {
    expect(prepareForGuest(business({ website })).provider.website).toBe(expected);
  });

  it("keeps an ordinary link exactly, and a social one social", () => {
    const facebook = "https://www.facebook.com/profile.php?id=100063512345678";
    expect(prepareForGuest(business({ website: facebook })).provider.website).toBe(facebook);
    const cleaned = prepareForGuest(business({ website: "https://www.facebook.com/salon-5145550123" })).provider.website;
    expect(isSocialProfileUrl(cleaned)).toBe(true);
  });

  it("never edits the original, which the operator's pages share", () => {
    const original = business({ name: "Salon 514-555-0123" });
    const before = structuredClone(original);
    withoutPhone(prepareForGuest(original));
    expect(original).toEqual(before);
  });
});
