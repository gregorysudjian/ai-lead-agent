import Link from "next/link";

import { googleMapsSearchUrl } from "@/lib/catalog/maps-link";
import { toSearchParams, type CatalogQuery, type ScoredBusiness } from "@/lib/catalog/search";
import { classifyWebsite, websiteBadgeLabel } from "@/lib/format";
import { formatPhone, phoneHref } from "@/lib/phone";
import { isSocialProfileUrl } from "@/lib/social-hosts";

import { PriorityBadge } from "../lead-row";
import { Badge, Card, FOCUS_RING, LINK } from "../ui/primitives";
import { AddToLeadsButton } from "./add-to-leads-button";

/**
 * One business in the catalog.
 *
 * No "use client": it holds no state, so it renders on the server and ships
 * as HTML. Only the Add button brings its own client boundary.
 *
 * Every statement is about what the provider LISTED. "No website listed" is
 * never "no website", and a business the latest release dropped reads "no
 * longer listed", never "closed" -- CLAUDE.md rule 7, on every card.
 *
 * The whole card opens the business's page: the name's link is stretched over
 * the card with an absolutely positioned pseudo-element, and the few controls
 * that do something else (the phone, the website, Add, Maps) sit above it.
 * One real link, so a screen reader hears the name once, not a card-sized
 * blob of text.
 */

/** Lifts a control above the stretched card link so it stays clickable. */
const ABOVE = "relative z-10";

function WebsiteLine({ website }: { website: string | null }) {
  const rendering = classifyWebsite(website);
  const prospect = website === null || isSocialProfileUrl(website);
  const badge = <Badge tone={prospect ? "amber" : "slate"}>{websiteBadgeLabel(website)}</Badge>;

  if (rendering.kind !== "linkable") return badge;

  // Linked either way. A social page is often the best look at a business
  // with no website -- its photos are what a demo will be compared against.
  return (
    <a
      href={rendering.href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      title={rendering.href}
      className={`${ABOVE} inline-flex rounded-full hover:opacity-80 ${FOCUS_RING}`}
    >
      {badge}
      <span className="sr-only"> {rendering.href} (opens in a new tab)</span>
    </a>
  );
}

function PhoneLine({ phone }: { phone: string | null }) {
  if (phone === null) {
    return <span className="text-slate-500 dark:text-slate-400">Phone not listed</span>;
  }
  const dial = phoneHref(phone);
  if (dial === null) {
    return <span className="tabular-nums text-slate-700 dark:text-slate-300">{phone}</span>;
  }
  return (
    <a href={dial} className={`${ABOVE} tabular-nums ${LINK}`}>
      {formatPhone(phone)}
    </a>
  );
}

/**
 * `listQuery` is the search this card was shown in. It rides along on the
 * link so the business page's "Back to businesses" returns to that exact list
 * -- same filters, same page -- instead of the unfiltered first page.
 */
export function BusinessCard({
  item,
  listQuery,
  guest = false,
}: {
  item: ScoredBusiness;
  listQuery?: CatalogQuery;
  /** The phone was removed on the server; say so instead of "not listed". */
  guest?: boolean;
}) {
  const listParams = listQuery ? toSearchParams(listQuery).toString() : "";
  const { business, score, isNew, isGone } = item;
  const { provider } = business;

  return (
    <Card
      as="li"
      className={`group relative flex flex-col p-4 transition-shadow hover:border-slate-300 hover:shadow-md sm:p-5 dark:hover:border-slate-700 ${isGone ? "opacity-70" : ""}`}
    >
      <div className="flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 truncate text-xs font-medium text-slate-600 dark:text-slate-400">
            {provider.category} · {provider.city}
          </p>
          <div className="flex shrink-0 gap-1.5">
            {isNew ? <Badge tone="indigo">New</Badge> : null}
            {isGone ? (
              <Badge tone="slate" title="The latest data release no longer lists this business">
                No longer listed
              </Badge>
            ) : null}
          </div>
        </div>

        {/* The name opens the full record, where the Add decision is made
            with everything in view -- and its link covers the whole card. */}
        <h3 className="mt-1 text-base leading-snug font-semibold tracking-tight break-words text-slate-900 group-hover:text-indigo-700 dark:text-slate-50 dark:group-hover:text-indigo-300">
          <Link
            href={`/businesses/${business.id}${listParams ? `?${listParams}` : ""}`}
            className={`rounded after:absolute after:inset-0 after:rounded-xl ${FOCUS_RING}`}
          >
            {provider.name}
          </Link>
        </h3>
        <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
          {provider.address ?? <span className="italic">Address not listed</span>}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <WebsiteLine website={provider.website} />
          <PriorityBadge score={score} />
        </div>

        <p className="mt-2 text-sm">
          {guest ? (
            <span className="text-slate-500 dark:text-slate-400">Phone hidden in guest view</span>
          ) : (
            <PhoneLine phone={provider.phone} />
          )}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {business.leadId !== null ? (
          <Link
            href={`/leads/${business.leadId}`}
            className={`${ABOVE} inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/60 ${FOCUS_RING}`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="h-3.5 w-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            In your leads
            <span aria-hidden="true">→</span>
            <span className="sr-only"> : open the lead for {provider.name}</span>
          </Link>
        ) : (
          <span className={ABOVE}>
            <AddToLeadsButton businessId={business.id} businessName={provider.name} />
          </span>
        )}

        {/* The site preview lives on the business's page, one click in. */}
        <a
          href={googleMapsSearchUrl(provider, business.googleCheck?.placeId ?? null)}
          target="_blank"
          rel="noopener noreferrer"
          className={`${ABOVE} inline-flex items-center gap-1 text-xs ${LINK}`}
        >
          Google Maps
          <span aria-hidden="true">↗</span>
          <span className="sr-only"> for {provider.name} (opens in a new tab)</span>
        </a>
      </div>
    </Card>
  );
}
