import type { CatalogBusiness } from "../catalog/types";

/**
 * What is taken out of a catalog business before a guest may receive it.
 *
 * Two steps, because the ranking needs a phone to EXIST while a guest must
 * never learn what it is:
 *
 *   1. `prepareForGuest` runs BEFORE search and scoring. It forgets which
 *      businesses are leads -- so no filter, count, sort or link can reveal
 *      the operator's choices -- and removes phone numbers written into a
 *      name, an address or a link, so searching cannot confirm one either.
 *   2. `withoutPhone` runs AFTER scoring, on what is about to be shown.
 *
 * Numbers really do hide outside the phone field: directory links such as
 * "5145550123.pj.ca" and names that end in a number. Pure; copies, never edits
 * (the rows are shared with the operator's pages through a cache).
 */

/** A North American phone number, however it is punctuated. */
const PHONE = /(?<!\d)(?:\+?1[\s.\-–]*)?\(?[2-9]\d{2}\)?[\s.\-–]*\d{3}[\s.\-–]*\d{4}(?!\d)/g;

const digitsOf = (text: string) => text.replace(/\D/g, "");

/** Whether the text holds a phone number, or this business's own digits. */
export function containsPhone(text: string, own: string | null = null): boolean {
  PHONE.lastIndex = 0;
  if (PHONE.test(text)) return true;
  const ownDigits = own === null ? "" : digitsOf(own).slice(-10);
  return ownDigits.length === 10 && digitsOf(text).includes(ownDigits);
}

function redactText(text: string, own: string | null): string {
  if (!containsPhone(text, own)) return text;
  const cleaned = text.replace(PHONE, " ").replace(/\s{2,}/g, " ").replace(/[\s\-–,:(]+$/, "").trim();
  // Something still spells the number out in a way the pattern missed.
  return containsPhone(cleaned, own) || cleaned.length === 0 ? "Hidden in guest view" : cleaned;
}

/**
 * The link with any phone number removed: the number's part of the host name
 * goes, and a path or query that carries one goes whole. The site it points
 * at stays the same kind (directory, social, own), so the "no website" label
 * and the ranking do not change.
 */
function redactWebsite(website: string, own: string | null): string {
  let decoded = website;
  try {
    decoded = decodeURIComponent(website);
  } catch {
    // A malformed escape: judge the text as it is.
  }
  if (!containsPhone(website, own) && !containsPhone(decoded, own)) return website;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(website) ? website : `https://${website}`);
    const labels = url.hostname.split(".").filter((label) => !containsPhone(label, own));
    if (/^https?:$/.test(url.protocol) && labels.filter((label) => label !== "www").length >= 2) {
      const cleaned = `${url.protocol}//${labels.join(".")}/`;
      if (!containsPhone(cleaned, own)) return cleaned;
    }
  } catch {
    // Not a URL we can take apart: withhold it.
  }
  // Still "a website is listed", which is true; just not which one.
  return "Hidden in guest view";
}

/** Step 1: before search and scoring. */
export function prepareForGuest(business: CatalogBusiness): CatalogBusiness {
  const { provider } = business;
  const { phone } = provider;
  return {
    ...business,
    leadId: null,
    provider: {
      ...provider,
      name: redactText(provider.name, phone),
      city: redactText(provider.city, phone),
      address: provider.address === null ? null : redactText(provider.address, phone),
      website: provider.website === null ? null : redactWebsite(provider.website, phone),
    },
  };
}

/** Step 2: after scoring. */
export function withoutPhone(business: CatalogBusiness): CatalogBusiness {
  return { ...business, provider: { ...business.provider, phone: null } };
}
