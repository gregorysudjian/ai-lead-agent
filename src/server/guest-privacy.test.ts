import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { containsPhone } from "@/lib/guest/redact";
import { DEFAULT_QUERY } from "@/lib/catalog/search";
import type { CatalogBusiness } from "@/lib/catalog/types";
import type { Lead } from "@/lib/types";

/**
 * What a guest can and cannot receive.
 *
 * The stores below are filled with secrets that are easy to recognise. A
 * guest's data must contain none of them, and the private stores must not
 * even be opened: data that is never read cannot be sent by accident.
 */

const LEAD_ID = "11111111-1111-4111-8111-111111111111";
const BUSINESS_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_ID = "33333333-3333-4333-8333-333333333333";
const PHONE = "+15145550123";
const SECRETS = ["SECRET", LEAD_ID, "5550123", "555-0123"];

const provider = (name: string, extra: Partial<Lead["provider"]> = {}): Lead["provider"] => ({
  externalId: "ext", source: "overture", name, category: "Hair salon", city: "Montréal", address: "1 rue A",
  phone: PHONE, website: null, rating: null, reviewCount: null, openingHours: null, fetchedAt: "2026-01-01T00:00:00Z", ...extra,
});
const row = (id: string, leadId: string | null, p: Lead["provider"], verified = true): CatalogBusiness => ({
  id, leadId, municipality: "Montréal", location: null,
  firstSeenAt: "2026-01-01T00:00:00Z", lastSeenAt: "2026-01-01T00:00:00Z", firstSeenRelease: "2026-01-01.0", lastSeenRelease: "2026-01-01.0",
  googleCheck: verified ? { verdict: "verified", placeId: `place-${id}`, checkedAt: "2026-01-01T00:00:00Z" } : null,
  provider: p,
});

const ROWS = [
  row(BUSINESS_ID, LEAD_ID, provider("Salon Alpha")),
  row(OTHER_ID, null, provider("Salon Beta 514-555-0123", { phone: null, website: "http://www.5145550123.pj.ca" })),
  // In search only BECAUSE it is a lead, so showing it would reveal the choice.
  row("44444444-4444-4444-8444-444444444444", "lead-SECRET", provider("Salon SECRET"), false),
];
const LEAD: Lead = { id: LEAD_ID, status: "new", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", provider: provider("Lead SECRET") };

const { opened } = vi.hoisted(() => ({ opened: [] as string[] }));

vi.mock("@/server/repo", () => {
  /** A private store: every read is noted, and returns a secret. */
  const secret = (name: string, value: () => unknown) => () => {
    opened.push(name);
    return {
      list: async () => [value()], findById: async () => value(), listRecent: async () => [value()],
      listForLead: async () => [value()], latestForLead: async () => null, listForDemo: async () => [value()],
    };
  };
  const other = () => ({ id: "x", note: "SECRET note", body: "SECRET message" });
  return {
    getLeadRepository: secret("leads", () => LEAD),
    getAnalysisRepository: secret("analyses", other),
    getDemoSiteRepository: secret("demos", other),
    getDemoShareRepository: secret("shares", other),
    getBusinessProfileRepository: secret("profiles", other),
    getOutreachRepository: secret("outreach", other),
    getCatalogRepository: () => ({
      listAll: async () => ROWS, findById: async (id: string) => ROWS.find((r) => r.id === id) ?? null, recentRuns: async () => [],
    }),
  };
});

const data = await import("./viewer-data");
const guest = { sub: "guest" };
const operator = { sub: "operator" };

function expectNoSecrets(value: unknown) {
  const text = JSON.stringify(value);
  for (const secret of SECRETS) expect(text).not.toContain(secret);
}

beforeEach(() => {
  opened.length = 0;
});

describe("a guest cannot see the operator's work", () => {
  it("gets made-up leads, and no private store is opened", async () => {
    const { leads } = await data.leadsFor(guest, "test");
    expect(leads.length).toBeGreaterThan(0);
    for (const lead of leads) {
      expect(lead.id).toMatch(/^sample-/);
      expect(lead.provider.name).toContain("Exemple");
      expect(lead.provider.phone).toBeNull();
    }
    expectNoSecrets(leads);
    expect(opened).toEqual([]);
  });

  it("gets nothing for a real lead's or demo's id, exactly as for an unknown one", async () => {
    expect(await data.leadWorkspaceFor(guest, LEAD_ID)).toBeNull();
    expect(await data.leadWorkspaceFor(guest, "nothing")).toBeNull();
    expect(await data.demoFor(guest, OTHER_ID)).toBeNull();
    expect(await data.sharesFor(guest, OTHER_ID)).toEqual([]);
    expect(opened).toEqual([]);
  });

  it("gets a complete sample lead: research, strategy, demo and message, with no phone", async () => {
    for (const lead of (await data.leadsFor(guest, "test")).leads) {
      const work = await data.leadWorkspaceFor(guest, lead.id);
      expect(work?.profiles).toHaveLength(1);
      expect(work?.analyses).toHaveLength(1);
      expect(work?.demos).toHaveLength(1);
      expect(work?.outreach?.records).toHaveLength(1);
      expectNoSecrets(work);
      expect(work?.outreach?.sheet.points.some((point) => point.channel === "phone")).toBe(false);
      // The design seed is a long random number, not a phone.
      const text = JSON.stringify(work, (key, value) => (key === "seed" ? undefined : value));
      expect(containsPhone(text)).toBe(false);
    }
    expect(opened).toEqual([]);
  });

  it("gets sample demo sites that open", async () => {
    const demos = await data.demosFor(guest);
    expect(demos.length).toBeGreaterThan(0);
    for (const demo of demos) {
      expect((await data.demoFor(guest, demo.id))?.spec.business.name).toContain("Exemple");
      expect(demo.spec.business.phone).toBeNull();
    }
    // Four different designs, or the page undersells the generator.
    expect(new Set(demos.map((demo) => demo.spec.design?.direction)).size).toBe(demos.length);
    expect(opened).toEqual([]);
  });
});

describe("a guest cannot learn a phone number or a lead from the catalog", () => {
  it("sees the businesses, without phones, lead links or lead-only rows", async () => {
    const { result } = await data.catalogPageFor(guest, DEFAULT_QUERY);
    expect(result.results.map((item) => item.business.provider.name).sort()).toEqual(["Salon Alpha", "Salon Beta"]);
    expect(result.summary.inLeads).toBe(0);
    expectNoSecrets(result);
  });

  it("gets the same answer whatever the lead filter in the URL says", async () => {
    const plain = await data.catalogPageFor(guest, DEFAULT_QUERY);
    for (const leads of ["only", "hide"] as const) {
      expect((await data.catalogPageFor(guest, { ...DEFAULT_QUERY, leads })).result).toEqual(plain.result);
    }
  });

  it("cannot confirm a number by searching for it", async () => {
    for (const q of ["555", "5145550123", "514-555"]) {
      expect((await data.catalogPageFor(guest, { ...DEFAULT_QUERY, q })).result.total).toBe(0);
    }
  });

  it("still sees the real ranking, phone points included", async () => {
    const forGuest = await data.catalogPageFor(guest, DEFAULT_QUERY);
    const forOperator = await data.catalogPageFor(operator, DEFAULT_QUERY);
    const score = (page: typeof forGuest) => page.result.results.find((item) => item.business.id === BUSINESS_ID)?.score;
    expect(score(forGuest)?.total).toBe(80);
    expect(score(forGuest)).toEqual(score(forOperator));
    expect((await data.businessFor(guest, BUSINESS_ID))?.score).toEqual(score(forOperator));
  });

  it("sees one business, the design grid and a preview without either", async () => {
    for (const id of [BUSINESS_ID, OTHER_ID]) {
      expectNoSecrets(await data.businessFor(guest, id));
      expectNoSecrets(await data.businessNameFor(guest, id));
      const lab = await data.labDemoFor(guest, id, 0);
      expect(lab?.spec.business.phone).toBeNull();
      expectNoSecrets(lab);
    }
    const grid = (await data.allBusinessesFor(guest)).filter((b) => !b.provider.name.includes("SECRET"));
    expectNoSecrets(grid);
    expect((await data.allBusinessesFor(guest)).every((b) => b.leadId === null && b.provider.phone === null)).toBe(true);
    expect(opened).toEqual([]);
  });
});

describe("the operator still sees everything", () => {
  it("reads the real leads, phones and lead links, even after a guest looked", async () => {
    await data.catalogPageFor(guest, DEFAULT_QUERY);
    const page = await data.catalogPageFor(operator, DEFAULT_QUERY);
    const alpha = page.result.results.find((item) => item.business.id === BUSINESS_ID);
    expect(alpha?.business.leadId).toBe(LEAD_ID);
    expect(alpha?.business.provider.phone).toBe(PHONE);
    expect(page.result.total).toBe(3);
    expect((await data.leadsFor(operator, "test")).leads).toEqual([LEAD]);
    expect((await data.leadWorkspaceFor(operator, LEAD_ID))?.lead).toEqual(LEAD);
    expect((await data.businessFor(operator, BUSINESS_ID))?.business.provider.phone).toBe(PHONE);
  });
});

/**
 * The tests above cover `viewer-data`. This one keeps it the only door: a page
 * that reads a store itself would send a guest whatever it found.
 */
describe("pages read data only through viewer-data", () => {
  const APP = path.join(process.cwd(), "src", "app");
  /** Reachable without a session; its access control is the share token. */
  const EXEMPT = new Set(["s/[token]/page.tsx"]);
  /** The server modules a page may import, and what makes each one safe. */
  const ALLOWED = new Set([
    "@/server/viewer-data",
    "@/server/auth",
    "@/server/env", // settings, no records
    "@/server/analysis", "@/server/demo", "@/server/research", // which provider is configured
  ]);

  const files = readdirSync(APP, { recursive: true, encoding: "utf8" })
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => /(^|\/)(page|layout)\.tsx$/.test(file) && !EXEMPT.has(file));

  it("finds the pages", () => expect(files.length).toBeGreaterThanOrEqual(9));

  it.each(files)("%s", (file) => {
    const source = readFileSync(path.join(APP, file), "utf8");
    const imports = [...source.matchAll(/^(import[^;]*?)from\s+"(@\/server\/[^"]+)"/gm)];
    for (const [, clause, from] of imports) {
      if (from === "@/server/catalog-service") {
        // The area constant and a type only -- never the unredacted search.
        expect(clause).not.toMatch(/\bcatalogPage\b/);
        continue;
      }
      expect(ALLOWED, `${file} imports ${from}`).toContain(from);
    }
    expect(source).not.toMatch(/import\(\s*["']@\/server/);
  });
});
