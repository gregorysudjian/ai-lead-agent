import "server-only";

import type { Analysis } from "@/lib/analysis";
import { deriveAnalysisFacts, toProviderInput } from "@/lib/analysis-facts";
import type { BusinessProfile } from "@/lib/business-profile";
import type { DemoSite } from "@/lib/demo-site";
import { buildContactSheet, composeOutreachDraft, type ContactSheet, type OutreachRecord } from "@/lib/outreach";
import { deriveLeadObservations, deriveLeadSnapshotSource, toResearchInput } from "@/lib/profile-facts";
import type { Lead, LeadStatus } from "@/lib/types";
import { mockAnalysisProvider } from "@/server/analysis/mock";
import { mockDemoSiteProvider } from "@/server/demo/mock";
import { buildDemoSpec } from "@/server/demo-lab";
import { fileObservations, mergeCoverage } from "@/server/research-service";
import { mockResearchProvider } from "@/server/research/mock";

/**
 * Made-up leads, so a guest can see what the lead pages do.
 *
 * Nothing here is or resembles a stored record: the businesses do not exist,
 * every name says "Exemple", and no phone number is given, not even a fake
 * one. The work shown for each -- research, strategy, demo, message -- comes
 * from the application's own deterministic mock providers, imported by name,
 * so a guest's page view can never cost money. Nothing is read from or
 * written to a store.
 */

export interface LeadWorkspace {
  lead: Lead;
  analyses: Analysis[];
  demos: DemoSite[];
  profiles: BusinessProfile[];
  outreach: { sheet: ContactSheet; records: OutreachRecord[] } | null;
}

const MADE_AT = "2026-12-01T15:00:00.000Z";

interface Sample {
  key: string;
  name: string;
  category: string;
  address: string | null;
  website: string | null;
  rating: number | null;
  reviewCount: number | null;
  status: LeadStatus;
  /** Which of the designs its demo uses; chosen so the four look different. */
  variant: number;
}

const SAMPLES: readonly Sample[] = [
  { key: "coiffure", name: "Coiffure Exemple", category: "Hair salon", address: "100 rue Exemple", website: null, rating: 4.8, reviewCount: 212, status: "new", variant: 0 },
  { key: "barbier", name: "Barbier Exemple", category: "Barber shop", address: "200 rue Exemple", website: null, rating: 4.5, reviewCount: 64, status: "new", variant: 1 },
  { key: "ongles", name: "Ongles Exemple", category: "Nail salon", address: "300 rue Exemple", website: null, rating: null, reviewCount: null, status: "reviewed", variant: 2 },
  { key: "beaute", name: "Beauté Exemple", category: "Beauty salon", address: null, website: "https://example.com/", rating: 4.1, reviewCount: 18, status: "new", variant: 3 },
];

const leadIdOf = (sample: Sample) => `sample-${sample.key}`;
const demoIdOf = (sample: Sample) => `sample-demo-${sample.key}`;

function leadOf(sample: Sample): Lead {
  return {
    id: leadIdOf(sample),
    status: sample.status,
    createdAt: MADE_AT,
    updatedAt: MADE_AT,
    provider: {
      externalId: leadIdOf(sample),
      source: "mock",
      name: sample.name,
      category: sample.category,
      city: "Montréal",
      address: sample.address,
      phone: null,
      website: sample.website,
      rating: sample.rating,
      reviewCount: sample.reviewCount,
      openingHours: null,
      fetchedAt: MADE_AT,
    },
  };
}

async function analysisOf(lead: Lead): Promise<Analysis> {
  const facts = deriveAnalysisFacts(lead);
  const result = await mockAnalysisProvider.analyse(toProviderInput(facts));
  return {
    id: `${lead.id}-analysis`,
    leadId: lead.id,
    status: "complete",
    createdAt: MADE_AT,
    updatedAt: MADE_AT,
    provider: { name: mockAnalysisProvider.name, model: mockAnalysisProvider.model },
    facts,
    recommendations: result.recommendations,
    assumptions: result.assumptions,
    limitations: result.limitations,
  };
}

async function profileOf(lead: Lead): Promise<BusinessProfile> {
  const observations = deriveLeadObservations(lead);
  const result = await mockResearchProvider.research(toResearchInput(lead));
  return {
    id: `${lead.id}-profile`,
    leadId: lead.id,
    status: "complete",
    createdAt: MADE_AT,
    updatedAt: MADE_AT,
    researcher: { name: mockResearchProvider.name, version: mockResearchProvider.version },
    // Its own id as the reference: "mock:..." would mean nothing to a visitor.
    sources: [{ ...deriveLeadSnapshotSource(lead), reference: lead.id }, ...result.sources],
    facts: fileObservations([...observations, ...result.observations]),
    coverage: mergeCoverage(result.coverage, observations),
    limitations: result.limitations,
  };
}

async function demoOf(sample: Sample): Promise<DemoSite> {
  const lead = leadOf(sample);
  return {
    id: demoIdOf(sample),
    leadId: lead.id,
    analysisId: `${lead.id}-analysis`,
    status: "generated",
    createdAt: MADE_AT,
    updatedAt: MADE_AT,
    generator: { name: mockDemoSiteProvider.name, model: mockDemoSiteProvider.model },
    spec: await buildDemoSpec(lead, sample.variant),
  };
}

export function sampleLeads(): Lead[] {
  return SAMPLES.map(leadOf);
}

export async function sampleDemos(): Promise<DemoSite[]> {
  return Promise.all(SAMPLES.map(demoOf));
}

/** One sample demo, or null for any other id -- a real one included. */
export async function sampleDemo(id: string): Promise<DemoSite | null> {
  const sample = SAMPLES.find((entry) => demoIdOf(entry) === id);
  return sample ? demoOf(sample) : null;
}

/** One sample lead with its work, or null for any other id. */
export async function sampleWorkspace(id: string): Promise<LeadWorkspace | null> {
  const sample = SAMPLES.find((entry) => leadIdOf(entry) === id);
  if (!sample) return null;

  const lead = leadOf(sample);
  const [analysis, profile, demo] = await Promise.all([analysisOf(lead), profileOf(lead), demoOf(sample)]);
  const sheet = buildContactSheet(lead, profile);
  const draft = composeOutreachDraft(lead, sheet, "in-person");
  const record: OutreachRecord = {
    id: `${lead.id}-outreach`,
    leadId: lead.id,
    ...draft,
    status: "draft",
    outcome: "Sample note: bring the demo on a tablet and ask what they would change.",
    sentAt: null,
    createdAt: MADE_AT,
    updatedAt: MADE_AT,
  };
  return { lead, analyses: [analysis], demos: [demo], profiles: [profile], outreach: { sheet, records: [record] } };
}
