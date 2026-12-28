import "server-only";

import { catalogReleases, DEFAULT_QUERY, type CatalogQuery } from "@/lib/catalog/search";
import type { CatalogBusiness } from "@/lib/catalog/types";
import type { DemoSite } from "@/lib/demo-site";
import type { DemoShare } from "@/lib/demo-share";
import { prepareForGuest, withoutPhone } from "@/lib/guest/redact";
import { scoreSnapshot, type LeadScore } from "@/lib/scoring";
import type { Lead } from "@/lib/types";
import { analysesForLead } from "@/server/analysis-service";
import { isGuest, type SessionPayload } from "@/server/auth";
import { catalogPage, type CatalogPage } from "@/server/catalog-service";
import { labDemoForBusiness, type LabDemo } from "@/server/demo-lab";
import { demoSitesForLead, recentDemoSites } from "@/server/demo-service";
import { sampleDemo, sampleDemos, sampleLeads, sampleWorkspace, type LeadWorkspace } from "@/server/guest/samples";
import { loadLeads, type LeadsPageData } from "@/server/leads-page-data";
import { outreachForLead } from "@/server/outreach-service";
import { getCatalogRepository, getDemoSiteRepository, getLeadRepository } from "@/server/repo";
import { profilesForLead } from "@/server/research-service";
import { sharesForDemo } from "@/server/share-service";

/**
 * What each page may show, given who is looking.
 *
 * THE ONLY WAY A PAGE READS DATA. A guest must never receive the operator's
 * leads, notes, messages, demos or any phone number, and hiding them in the
 * markup would still send them to the browser. So the decision is made here,
 * where the data is read: for a guest the private stores are not opened at
 * all, and catalog businesses are redacted before anything renders.
 * `guest-privacy.test.ts` fails a page that reads a store or service directly.
 *
 * Every function takes the verified session first, so there is no call that
 * forgets to say who is asking.
 */

type Viewer = Pick<SessionPayload, "sub">;

// ── Leads ─────────────────────────────────────────────────────────────────

export async function leadsFor(viewer: Viewer, context: string): Promise<LeadsPageData> {
  if (isGuest(viewer)) return { leads: sampleLeads(), loadFailed: false };
  return loadLeads(context);
}

/** One lead and the work on it. Null when unknown -- to a guest, any real id is. */
export async function leadWorkspaceFor(viewer: Viewer, id: string): Promise<LeadWorkspace | null> {
  if (isGuest(viewer)) return sampleWorkspace(id);

  let lead: Lead | null;
  try {
    lead = await getLeadRepository().findById(id);
  } catch (error) {
    console.error(`[lead ${id}] could not read lead store:`, error);
    throw new Error("Could not load this lead.");
  }
  if (!lead) return null;

  // Read together, and each fails alone: an outreach store being unwell says
  // nothing about whether the analyses can be shown.
  const orElse = <T>(what: string, read: Promise<T>, fallback: T) =>
    read.catch((error: unknown) => {
      console.error(`[lead ${id}] could not read ${what}:`, error);
      return fallback;
    });
  const [analyses, demos, profiles, outreach] = await Promise.all([
    orElse("analyses", analysesForLead(id), []),
    orElse("demo sites", demoSitesForLead(id), []),
    orElse("business profiles", profilesForLead(id), []),
    orElse<LeadWorkspace["outreach"]>("outreach", outreachForLead(id), null),
  ]);
  return { lead, analyses, demos, profiles, outreach };
}

// ── Demos ─────────────────────────────────────────────────────────────────

export async function demosFor(viewer: Viewer): Promise<DemoSite[]> {
  return isGuest(viewer) ? sampleDemos() : recentDemoSites();
}

export async function demoFor(viewer: Viewer, id: string): Promise<DemoSite | null> {
  return isGuest(viewer) ? sampleDemo(id) : getDemoSiteRepository().findById(id);
}

/** A share link IS access to a demo, so a guest's are not even read. */
export async function sharesFor(viewer: Viewer, demoId: string): Promise<DemoShare[]> {
  return isGuest(viewer) ? [] : sharesForDemo(demoId);
}

// ── The catalog ───────────────────────────────────────────────────────────

export async function catalogPageFor(viewer: Viewer, query: CatalogQuery): Promise<CatalogPage> {
  if (!isGuest(viewer)) return catalogPage(query);

  const page = await catalogPage({ ...query, leads: DEFAULT_QUERY.leads }, prepareForGuest);
  return {
    ...page,
    result: {
      ...page.result,
      results: page.result.results.map((item) => ({ ...item, business: withoutPhone(item.business) })),
    },
  };
}

export interface BusinessView {
  business: CatalogBusiness;
  score: LeadScore;
  /** The latest release no longer lists it. */
  isGone: boolean;
}

export async function businessFor(viewer: Viewer, id: string): Promise<BusinessView | null> {
  const catalog = getCatalogRepository();
  const [stored, all] = await Promise.all([catalog.findById(id), catalog.listAll()]);
  if (stored === null) return null;

  const guest = isGuest(viewer);
  const business = guest ? prepareForGuest(stored) : stored;
  // "No longer listed" needs the newest release, which only the whole catalog
  // knows. Same rule the list applies, so the two can never disagree.
  const { latest } = catalogReleases(all);
  return {
    score: scoreSnapshot(business.provider),
    isGone: latest !== null && business.lastSeenRelease !== latest,
    business: guest ? withoutPhone(business) : business,
  };
}

/** Just the name, for a page title. */
export async function businessNameFor(viewer: Viewer, id: string): Promise<string | null> {
  const business = await getCatalogRepository().findById(id);
  if (business === null) return null;
  return (isGuest(viewer) ? prepareForGuest(business) : business).provider.name;
}

/** Every catalog row, for the design grid. */
export async function allBusinessesFor(viewer: Viewer): Promise<CatalogBusiness[]> {
  const all = await getCatalogRepository().listAll();
  return isGuest(viewer) ? all.map((business) => withoutPhone(prepareForGuest(business))) : all;
}

/** The site a business would get. A guest's has no phone, so no call button. */
export async function labDemoFor(viewer: Viewer, businessId: string, variant: number): Promise<LabDemo | null> {
  return labDemoForBusiness(
    businessId,
    variant,
    isGuest(viewer) ? (business) => withoutPhone(prepareForGuest(business)) : undefined,
  );
}
