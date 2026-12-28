import "server-only";

import { deriveAnalysisFacts, toProviderInput } from "@/lib/analysis-facts";
import type { CatalogBusiness } from "@/lib/catalog/types";
import { designFor } from "@/lib/demo-design/genome";
import type { DemoDesign } from "@/lib/demo-design/types";
import { deriveDemoSiteBusiness, toDemoGeneratorInput } from "@/lib/demo-facts";
import { enforceSampleFlags } from "@/lib/demo-sample-policy";
import type { DemoSiteSpec } from "@/lib/demo-site";
import type { Lead } from "@/lib/types";
import { mockAnalysisProvider } from "@/server/analysis/mock";
import { mockDemoSiteProvider } from "@/server/demo/mock";
import { getCatalogRepository } from "@/server/repo";

/**
 * The demo lab: a website for ANY catalog business, rendered in memory.
 *
 * ── WHAT IT IS FOR ────────────────────────────────────────────────────────
 *
 * Two jobs. For the operator, "what could this business's site look like?"
 * answered before deciding it is worth a lead. For whoever works on the
 * generator, a way to see a design for any of the 2,839 businesses in the
 * catalog -- every trade, every neighbourhood, long names and short, with and
 * without a phone -- without first creating leads and demos for them.
 *
 * ── WHAT IT DELIBERATELY DOES NOT DO ──────────────────────────────────────
 *
 *   - It writes nothing. No lead, no analysis, no demo row. A lab page is a
 *     rendering, not a record, so refreshing it a hundred times leaves the
 *     database exactly as it was.
 *   - It never calls a paid provider. The MOCK analyser and the MOCK demo
 *     generator are imported by name rather than through the configured
 *     providers, so no environment setting can turn a lab preview into an
 *     Anthropic call.
 *
 * Everything else is the real pipeline: the same fact derivation, the same
 * generator input, the same sample-flag enforcement a stored demo goes
 * through. What the lab shows is what generation would store.
 */

export interface LabDemo {
  business: CatalogBusiness;
  spec: DemoSiteSpec;
  /** The design genome this business gets at `variant`; pure, so never stored. */
  design: DemoDesign;
}

/**
 * The catalog business as the lead it would become.
 *
 * In memory only. The id is marked as a lab id so that nothing downstream can
 * mistake it for a stored lead.
 */
function asLead(business: CatalogBusiness): Lead {
  return {
    id: `lab-${business.id}`,
    status: "new",
    createdAt: business.firstSeenAt,
    updatedAt: business.lastSeenAt,
    provider: business.provider,
  };
}

/**
 * The whole demo generation would store for this lead, built in memory with
 * the mock providers. Used by the lab and by the guest view's samples.
 */
export async function buildDemoSpec(lead: Lead, variant: number): Promise<DemoSiteSpec & { design: DemoDesign }> {
  const analysis = await mockAnalysisProvider.analyse(toProviderInput(deriveAnalysisFacts(lead)));
  // No research profile: the lab shows what a demo looks like from the
  // discovery record alone, which is what a first demo is built from.
  const facts = deriveDemoSiteBusiness(lead, null);
  const input = toDemoGeneratorInput(facts, analysis.recommendations);
  const generated = await mockDemoSiteProvider.generate(input);
  const french = await mockDemoSiteProvider.generate({ ...input, locale: "fr" });

  const { name, category, address } = lead.provider;
  return {
    business: facts,
    content: enforceSampleFlags(generated, facts),
    design: designFor({ name, category, address }, variant),
    alternates: { fr: enforceSampleFlags(french, facts) },
  };
}

/**
 * The demo generation would produce for this business, or null if unknown.
 * `prepare` changes the business first; the guest view uses it to redact.
 */
export async function labDemoForBusiness(
  businessId: string,
  variant = 0,
  prepare: (business: CatalogBusiness) => CatalogBusiness = (business) => business,
): Promise<LabDemo | null> {
  const stored = await getCatalogRepository().findById(businessId);
  if (stored === null) return null;

  const business = prepare(stored);
  const spec = await buildDemoSpec(asLead(business), variant);
  return { business, spec, design: spec.design };
}
