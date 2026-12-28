# CLAUDE.md

Long-term instructions for this project. Read this before making changes.

## What this project is

A lead generation system for a web design business, with rule-based analysis and
demo sites (a Claude integration is written but not enabled). It discovers
local businesses via legitimate APIs, stores them as leads, identifies which
ones lack a website, ranks them, and helps generate personalized copy and demo
websites. A human reviews and approves everything before any outreach.

Example use: search "Hair salons in Montreal" -> get businesses with name,
category, address, phone, website (if any), rating, review count, opening
hours, and place ID -> flag the ones with no website.

## Hard rules (never violate)

1. **Never contact businesses automatically.** No email, SMS, form-fill, or
   any outbound message is ever sent by code. Outreach drafts are generated and
   stored for manual human review only. There is no "send" implementation.
2. **No scraping that violates terms of service.** Prefer official APIs
   (Google Places). Do not scrape Google search results or Maps HTML. Fetching
   a business's own public homepage to check that it exists/responds is
   acceptable; honor robots.txt, identify with a User-Agent, and rate-limit.
3. **Never expose API keys to the browser.** All third-party API calls happen
   server-side (Route Handlers / Server Actions). Never prefix a secret with
   `NEXT_PUBLIC_`.
4. **Secrets come from environment variables only.** No credentials in source,
   no credentials in git. `.env.local` is gitignored; `.env.example` is
   committed with empty placeholder values.
5. **No paid services connected without explicit approval.** Google Places,
   Anthropic API, and hosted Supabase stay behind provider interfaces with mock
   implementations until the user says otherwise.
6. **Follow Google Maps Platform policy for Places data.** When the real Google
   Places provider is implemented, look up the then-current Google Maps
   Platform storage and caching policies and follow them per content type --
   different fields carry different rules, and the rules change. Do not assume
   a fixed retention window from memory. Place IDs may be stored as permitted
   by those policies. Every record stores a `fetched_at` timestamp, and
   provider-sourced fields are treated as a refreshable cache kept separate
   from our own durable data (notes, status, approvals, generated copy).
7. **Do not overstate provider data.** A missing website from a discovery
   provider means "no website found or listed by that provider" -- not
   "confirmed to have no website." The UI, scoring, and any generated copy
   must preserve that distinction unless a later verification step actually
   confirms it. The same caution applies to every other absent field.

## Working agreement

- The user is learning while building. Explain architectural decisions briefly
  before implementing; don't dump large amounts of unexplained code.
- Build incrementally. One phase at a time, verified working before the next.
- Show a plan before making major structural changes.
- Prefer boring, readable solutions over clever ones. One developer maintains
  this.

## Tech stack

- **TypeScript everywhere.** `strict: true`. No `any` without a comment saying
  why.
- **Next.js (App Router)** — one deployable containing both UI and backend.
- **Tailwind CSS** for styling.
- **Data:** JSON file store behind a repository interface for local
  development; Supabase / PostgreSQL before deployment.
- **Deployment target:** Vercel (later).
- **Package manager:** npm.

## Architecture principles

- **Provider interfaces for every external dependency.** Business discovery
  (`PlacesProvider`) and AI (`AiProvider`) are interfaces with a mock
  implementation and a real implementation. The app selects one via an env var.
  This lets the whole pipeline be built and tested with zero API spend.
- **Repository interface for persistence.** UI and API routes never talk to a
  database driver directly; they call `LeadRepository`. Swapping the backing
  store touches one file.
- **The JSON `LeadRepository` is development-only.** It exists for local
  development and the mock-data phases. It is not production persistence: a
  JSON file on disk has no concurrency control, no integrity guarantees, and
  does not survive on Vercel's ephemeral filesystem. Persistent lead data must
  move to Supabase/PostgreSQL (or another real database) before deployment.
- **Scoring is deterministic, not AI.** Lead ranking is a pure, unit-tested
  function of known fields (has website, review count, rating, has phone). AI
  is used for qualitative analysis and copy generation only, never for ranking
  math.
- **Deduplication uses Place ID as the primary external identifier, with a
  normalized name+address match as a required secondary strategy.** Place IDs
  are stable in practice but are not guaranteed permanent -- Google can retire
  or replace them, and a business can be re-listed under a new one. So: store
  the Place ID as an external reference, never as our own primary key; give
  each lead an internal ID that never changes; keep the name+address match to
  catch a business that reappears under a different Place ID; and make the
  Place ID field refreshable/replaceable without rewriting the lead's history.
- **A lead keeps application-owned data and provider data structurally apart.**
  `Lead` holds what we own at the top level (`id`, `status`, `createdAt`,
  `updatedAt`) and the provider's latest snapshot under `lead.provider`.
  Rediscovery replaces the `provider` subtree wholesale, so our fields survive
  by construction rather than by remembering to preserve them, and the caching
  policy above applies to exactly one subtree. Do not flatten this.

- **OpenStreetMap data carries its provenance and attribution.** OSM-derived
  records keep `source: "osm"`, and any view showing them must credit
  OpenStreetMap with a link to openstreetmap.org/copyright and make the ODbL
  clear. Never present OSM data as though it came from another provider.
- **Public Overpass is shared community infrastructure, not our capacity.** The
  endpoint stays configurable (`OVERPASS_API_URL`), queries are bounded to one
  registry-defined area and category, and requests happen only in response to an
  explicit user search -- no crawling, polling, background refresh or retry
  loops. Public Nominatim is not part of the discovery pipeline; cities resolve
  through a curated registry instead.
- **User input never becomes provider query syntax.** Cities and categories are
  resolved against curated registries first, and unsupported values are rejected
  before any network call. Only registry-derived tokens reach a query.
- **Raw provider payloads are not persisted.** Provider responses pass through a
  pure normalization layer, and only the normalized domain fields are stored --
  never the upstream tag or record object.

- **Lead priority is deterministic, derived, and provider-independent.** It is
  computed from the current provider snapshot by a pure function, never
  persisted, never AI-generated, and never influenced by application-owned
  fields such as `status`. The provider `source` itself awards zero points: the
  same field values must score identically whoever supplied them. Weights sit on
  signals every provider can supply, with reputation as a bonus a richer
  provider may add -- never rescale one provider's reachable maximum to 100,
  which would make a score built on less evidence look equal to one built on
  more. A score is a review-order hint, not a prediction of purchase and not
  evidence about whether a business has a website.
- **Provider search metadata is request-level and never persisted.** Facts about
  a search -- whether it was capped, what the limit was -- belong to that
  request, not to any lead. A capped result must be reported as capped rather
  than silently looking complete.
- **Provider subtype tags outrank the user's search label.** When provider data
  itself identifies a more specific category, that wins over whichever
  overlapping search happened to find it, so a rediscovery cannot flip a stored
  category back and forth.

- **Every new table in `public` declares its own security explicitly.** A
  migration that creates an application-owned table must state, in that same
  migration: whether RLS is enabled, which policies exist (if any), and what
  `anon`, `authenticated` and `service_role` may each do. Never rely on
  Supabase or Postgres default privileges -- they have granted API roles
  unrequested access before, and the schema defaults for objects created by
  other roles still do. Grant only the operations that table's repository
  actually performs; that need not be the same set another table uses. For the
  current server-only pattern that means: RLS enabled, zero policies,
  `anon`/`authenticated` no access, and `service_role` limited to the verbs in
  use.

- **A `BusinessProfile` holds sourced facts; every fact names its source.**
  Research is a separate step producing a separate object -- enrichment never
  lands on `Lead`, `Analysis` or `DemoSite`. A fact is an `Observation`
  carrying a `sourceId` that must resolve to a `SourceRecord` in the same
  profile, checked on every read, so "where did we learn this?" always has an
  answer. `ObservationKind` is `stated | observed` and deliberately has no
  `inferred` member: a profile records evidence, an `Analysis` records
  proposals, and nothing may blur the two. Conflicting sources are all kept --
  reading one preferred value is a pure, non-destructive operation with a
  documented precedence (the business's own website first, our stored
  discovery record last). An empty field means nobody looked; `coverage` says
  which, and absence is never reported as a confirmed absence. Profiles are
  append-only, because the evidence behind a conversation with a business
  owner must stay exactly as it was on the day.

- **A demo site may show sample content, but never a checkable invention, and
  never unmarked.** A business worth approaching has no website, so a demo
  built strictly from evidence is a page of "To be added." slots that no owner
  can picture as their site. Generated pages therefore use category-typical
  placeholder copy from `demo-samples.ts`. Three rules keep that honest.
  (1) Every unevidenced section is marked `sample`, tagged visibly in the page
  and listed by name in the preview chrome. (2) The marking is not the
  generator's word: `enforceSampleFlags` recomputes it from the facts actually
  held and OR-s it in, so a generator can only ever mark MORE as sample, never
  present invention as confirmed. An analysis is not evidence -- a proposal
  cannot confirm a fact. (3) Sample copy stays editable-generic and never
  states a CHECKABLE SPECIFIC: no price, founding year, award, certification,
  named staff member, testimonial, review score, phone number, address, URL or
  clock time. Generic copy reads as a placeholder; one wrong specific reads as
  a lie and costs the conversation. Copy must also never invite an action the
  page cannot back -- no "give us a call" above a missing phone number. Real
  hours always beat the sample schedule, whether research read them on the
  business's own site or `parseOsmOpeningHours` recovered them from the
  discovery snapshot; with real hours and a real contact route the section is
  confirmed rather than marked. That parser is all-or-nothing by design: it
  understands a small, unambiguous subset of `opening_hours` and returns null
  for everything else, because a half-read schedule renders a confident, wrong
  "Closed" -- and a customer-facing page lists only the days it holds, never
  filling the rest in as closed the way the internal record view may.

- **A demo's look is derived from facts, not from prose, and must vary between
  businesses.** (This paragraph describes the ORIGINAL renderer, which still
  draws every demo stored before design genomes; new demos are drawn from a
  stored `DemoDesign` -- see below. The lessons hold for both.)
  `content.layout` picks one of four whole-page compositions and
  `content.theme` one of five palettes; both are NAMES from closed sets, and
  the renderer owns every grid, size and colour behind them. The layout is
  chosen page-level rather than per-section, because a page whose hero,
  services and gallery each pick their own arrangement reads as three designs
  stapled together -- coherence is most of what separates a designed page from
  a generated one. The theme is chosen by CATEGORY first: matching keywords
  against the analysis's free-text `designDirection` once gave every business
  in the database the same theme, because "high contrast for readability" is a
  note about legibility and matched the loudest palette. Prose is a bad thing
  to pattern match; a category is a fact. Within a category, a stable hash of
  the business's own name picks between two suitable options, so two salons on
  one street differ and regenerating never silently redesigns a site already
  shown to someone. Tailwind classes must be complete literals -- an assembled
  `grid-cols-${n}` type-checks, renders, and is silently never emitted. The
  reverse trap is just as real: Tailwind v4 scans COMMENTS as well as code, so
  writing a syntactically valid arbitrary-value utility inside a comment emits
  it as a real rule. Documenting one with an ellipsis where the variable goes
  produced an invalid declaration and broke every page in the app. Describe
  such utilities in words; never spell them out.

  Demo typography is set by plain CSS (`.demo-root` / `.demo-display` in
  `globals.css`) reading two custom properties, not by Tailwind utilities --
  a font that silently fails to apply is exactly the regression nobody
  notices. Faces are self-hosted through `next/font`, so a demo page still
  fetches nothing from a third party at runtime.

- **New demos are drawn from a stored design genome; old demos never change.**
  `lib/demo-design` computes a `DemoDesign` from facts (name, category,
  address) and a variant number: one of ten art directions, an OKLCH palette,
  two of 29 self-hosted faces, and a treatment per section. It is
  application-owned like `spec.business` -- a generator never chooses a colour,
  font or layout -- and it is STORED with the demo, so a page a business has
  seen keeps looking exactly like that when the design code changes. A spec
  without a design is a demo from before designs existed and renders through
  the original renderer (`demo-site-view.tsx`), untouched; `RenderedDemo` is
  the one place that decides. Every value in a design is a closed-set name or
  a `#rrggbb` hex checked by `validateDemoDesign`, and colours reach the page
  only as CSS custom properties. Palettes are generated, so readability is
  TESTED, not assumed: every direction x ground x hundreds of seeds must pass
  WCAG ratios (ink 7:1, muted and accent text 4.5:1). The same business and
  variant always give the same design; "try another design" is a new variant
  stored as a new demo.

- **Demos are French first, and the two languages are one page.** Quebec's
  Charter of the French language requires a Quebec business's site in French
  at least as prominently, so a demo opens in French with English at
  `?lang=en`. English copy is `spec.content` (as it always was); French is
  `spec.alternates.fr`, and the mapping layer rejects a French page whose
  structure -- sections, counts, button actions, sample flags -- differs from
  the English one. Sample copy lives in parallel pools
  (`demo-samples-en.ts` / `demo-samples-fr.ts`): entry i says the same thing
  in both, and a business's name picks the same index in both. The French
  obeys every honesty rule in its own words ("depuis 1998", "primé", "prix",
  "appelez" above a missing phone) and its own typography: a non-breaking
  space before `?` and `:`, and never `de {city}` in a template (French
  elides before a vowel). JavaScript's `\s` MATCHES the non-breaking space, so
  never split display text on it. A generator lists the languages it can
  write with identical structure (`DemoSiteProvider.locales`); the
  Claude-backed one lists English only.

- **A demo is written for the trade the business's own name states, and its
  facts are spelled for the page's language.** Providers file loosely: Overture
  puts hairdressers under its catch-all "beauty salon" and OpenStreetMap tags
  barbershops `hairdresser`, so "Coiffure Xena" got a page about lashes and
  "G&G Barbershop" one about balayage. `demoTradeFor` (`lib/demo-trade.ts`)
  lets a trade word in the NAME outrank the filing, in two directions only --
  beauty salon to a specific trade, hair salon to barber -- and a name with
  two trades decides nothing. It changes what a DEMO is written for; the lead,
  the catalog, filters and priority keep the provider's category. Facts the
  renderer prints are localized there, not stored twice: the city through
  `localizedCity` ("Montréal" on a French page whatever the provider stored),
  parsed opening hours through `localizeHoursLine` (only a line in exactly the
  stored shape -- hours in a business's own words are never half-translated),
  and the city line is dropped when the address already names it. A page never
  repeats a heading: the collision is decided on the English pools and
  resolved by index, so both languages move together.

- **Demo motion is CSS, optional and finite.** Everything that moves sits
  inside `prefers-reduced-motion: no-preference`; scroll-driven effects sit
  inside `@supports (animation-timeline: view())` and rest in their final,
  visible state. A reveal must COMPLETE within the element's own entry range
  -- a range that ends later cannot be reached by anything in the last screen
  of a page, which left a footer permanently half-transparent. The only
  JavaScript is a small island (cursor and magnetic buttons on fine pointers,
  and an IntersectionObserver fallback that hides nothing until it has run).
  The renderer's plain CSS lives in the `components` cascade layer, below
  Tailwind's utilities; unlayered, it silently overrode them. Screenshots
  taken with reduced motion hide motion bugs: check both.

- **The demo lab writes nothing and costs nothing.** `/demos/lab` renders the
  site generation would produce for any catalog business, in memory, with the
  MOCK analyser and generator imported by name, so no setting can turn a
  preview into a paid call or a stored row. `scripts/demo-screens.mts`
  photographs lab pages (Edge via `playwright-core`) for review; look at the
  pictures -- most renderer bugs so far were found only by looking.

- **A demo is shown to a business through a share, never through a guessable
  URL.** `/s/[token]` is the only route in the application reachable without a
  session, and its access control is a `DemoShare`: 32 random bytes minted
  server-side, never derived from the demo id, always carrying an expiry, and
  revocable. Revoking sets a timestamp rather than deleting the row, because
  "what did we show them, and when" is what a later conversation needs. Unknown,
  expired, revoked and "the demo is gone" all render the SAME 404 -- a distinct
  "this link expired" confirms to a stranger holding a guess that the token was
  once real. The public page performs no write, so nothing an unauthenticated
  visitor does can change stored state, and it carries none of the operator
  chrome: no lead, no analysis, no generator, no links back into the dashboard.
  The sample-content marks DO stay, because the shared page is the one place the
  business owner actually reads them. Adding a second public route means adding
  it to `PUBLIC_PREFIXES` in `proxy.ts` AND to the allow-list in
  `auth-coverage.test.ts`, which is the visible diff that makes it reviewable.

- **A read-only guest changes nothing and never receives private work.** The operator
  asked (2026-09-16) for recruiters to open the live app without the
  password. "Continue as guest" on the login page issues a real signed
  session whose subject is `guest` (a day long, rate-limited, switched off by
  `GUEST_ACCESS=off`). The lock is one fact kept true: every write is a route
  handler, and `requireApiSession()` answers a guest with 403 before any
  handler runs (`server/auth/access.ts`). Pages never call the API,
  so a guest loses no page by that. `auth-coverage.test.ts` fails a new
  Server Action outside the login page, because an action would be a write
  path around the API guard. Disabled buttons (`useIsGuest`) are courtesy,
  not the lock. A demo's share links are never read for a guest, because a
  link IS access to that demo.

  The operator then asked (2026-12-28) that a guest never receive their leads,
  notes, messages, stored demos or ANY phone number. That is decided where data
  is read, not in markup: every page reads through `server/viewer-data.ts`,
  which takes the session first. For a guest the private stores are not opened;
  made-up "Exemple" leads (`server/guest/samples.ts`, no phone, not even a fake
  one) stand in, labelled as samples, and any real lead or demo id is a 404
  like an unknown one. Catalog rows are redacted in two steps
  (`lib/guest/redact.ts`): `leadId` and numbers written into names, addresses
  and links go BEFORE search, so no filter, count or query reveals them; the
  phone field goes AFTER scoring, so the ranking stays true. Numbers really do
  hide in links ("5145550123.pj.ca"). `guest-privacy.test.ts` fails a page that
  imports a store or service directly. `/s/[token]` is unaffected.

- **Two discovery datasets, kept apart and kept honest.** OpenStreetMap is
  queried live per search through Overpass, which is shared community
  infrastructure and must never be region-tiled or crawled. Overture Maps is
  ingested in BULK from its public Parquet, filtered to a region and the twelve
  trades, and stored -- that is what makes state- and country-scale search
  possible at all, because there is no per-query result cap on our own
  database. A place therefore carries `source: "osm"` or `source: "overture"`
  and never both, and each carries its own attribution: ODbL for OSM,
  CDLA-Permissive 2.0 for Overture. Neither may be presented as the other.

  Exact name+address dedupe does NOT work across the two: measured against
  230 OSM leads, 73 had a same-named Overture record and exact matching found
  four, because the datasets write one address two ways ("743 Avenue Atwater"
  / "743 Atwater Ave"). Cross-dataset matching uses `sameStreetAddress` --
  civic number, street and direction, with Est and Ouest kept apart because in
  Montreal they are kilometres apart -- and coordinates where both sides have
  them. A false merge is still worse than a duplicate: ambiguity links nothing.

  Two rules the ingest holds. Overture's `confidence` is a FILTER, not a
  field: below 0.5 a place often does not exist, and approaching a business
  that is not there wastes the operator's time -- but storing the number would
  mean changing the domain type, every provider and the leads table to carry
  something one source supplies. And an unrecognised Overture category maps to
  `null` and is skipped rather than approximated, because a bakery filed as a
  restaurant produces a demo about the wrong business. The exclusions are data,
  not comments: `it_service_and_computer_repair` contains "repair" and is not a
  garage.

  Overture's schema is not ours and does change: the 2026-09-23 release
  replaced `categories.primary` with `taxonomy.primary` (and renamed `spas` to
  `spa`), and the weekly refresh failed every Monday for seven weeks unseen.
  Only the newest few releases stay hosted, so the reader follows the current
  schema rather than supporting old ones. A scheduled job that fails silently
  is not running: check the Actions tab when "updated" on the dashboard is
  more than a month old. The 2026-11-18 release then changed a VALUE rather
  than a column -- provinces went from `QC` to `CA-QC`, with both in one file --
  so region filters go through `overtureRegionCondition`, never a literal.

  The bulk reader's bounding box PRUNES; the address codes DECIDE. A box alone
  sweeps in the neighbouring state, codes alone force a full scan of 7GB.

- **The business catalog is not the lead list.** `businesses` holds every
  hair and beauty business on the island of Montreal, refreshed in bulk from
  Overture; `leads` holds only the businesses the operator chose. Search reads
  the catalog and NEVER creates a lead -- a lead is made only by an explicit,
  per-business Add, and there is no bulk add. This is the rule the old search
  broke: it wrote every result straight into leads, so the lead list meant
  "whatever the searches returned".

  The catalog follows the lead's structure -- our fields at the top level, the
  provider snapshot under `provider`, replaced wholesale on refresh -- and its
  dedupe lives inside `CatalogRepository.refresh`, planned by the pure
  `planCatalogUpsert`, so no loader can write beside the rules. Nothing in the
  catalog is ever deleted: a business the latest release no longer lists is
  shown as "no longer listed", never "closed". Coordinates live on catalog
  rows only, never in `Lead.provider`, so Google's 30-day coordinate limit can
  never reach a lead. Priority is computed at search time and never stored.

  Its area is the island (`lib/catalog/area.ts`): the City of Montréal's
  boroughs plus the fifteen demerged municipalities. The box prunes; the
  provider's own locality decides, so a Laval shop or a row misfiled onto
  Montreal coordinates stays out. Its trades (`lib/catalog/trades.ts`) are a
  subset of the category registry, not a second registry.

  Google Maps appears as a link (`googleMapsSearchUrl`) -- a keyless Maps
  URL a human opens to check reviews and photos -- and in ONE approved check.
  Google's names, phones, websites, ratings and coordinates are never stored
  in the catalog: its terms forbid warehousing them, and scraping Maps is
  rule 2.

- **The Google Maps check hides businesses Google cannot find; it stores only
  a place id.** The operator asked (2026-09-12) for every catalog business to
  have a real Google Maps listing. `scripts/catalog-google-check.mts`, run by
  hand, asks Google Places Text Search for each business near where we have it
  and `judgeGoogleMatch` decides: the NAME must agree (on its distinctive
  words -- every salon shares "salon") and the POSITION must agree, with more
  distance allowed the closer the names match, because Google always answers
  with something and the salon next door is not ours. A business Google does
  not find -- after a second, name-only search, since a query with a street
  address sometimes returns the address itself -- is `not_found`; a matched
  place Google marks permanently closed is `closed`; both are hidden from
  search, never deleted. Anything suggestive but undecided, including the
  same name at another address (our address may be stale), is `uncertain`.

  Search offers ONLY what the check verified. The operator asked (2026-11-15)
  for every business in search to have correct details, and measuring settled
  what "uncertain" meant: all 209 were businesses Google lists under that name
  somewhere else, 270 m to several kilometres from our address -- so the
  address we would show, and build a demo around, was wrong. Uncertain and
  not-yet-checked rows are therefore hidden like failed ones
  (`hiddenByGoogleCheck`), each row's page says why, and the list's footnote
  counts every hidden kind. Only a FAILED check (`failsGoogleCheck`: not found
  or closed) removes a lead. Two rows the check matched to one Google place
  are one business listed twice: search shows one (`preferredForPlace`), a
  pure choice that is never stored. A verdict judges a name, an address and a
  position, so a refresh that changes any of them clears it
  (`verdictStillApplies`); cosmetic rewrites keep it. The Monday job runs the
  check after a committed refresh, which looks up only rows with no verdict --
  new businesses and cleared ones -- and never touches a lead. Until it has, a
  business is not in search, and the dashboard says how many are waiting and
  when no refresh has completed in 45 days (`lib/catalog/health.ts`). The
  verdict is ours; from Google only the matched place id is kept, which its
  terms allow indefinitely, and it makes the Maps link open the exact listing.
  "Not found" is worded as narrowly as it is known -- one lookup found no
  matching place -- never "fake" or "closed".

  Cost is guarded in the database, not in memory: every call is written to
  `google_api_calls` BEFORE it is made, and the script stops at a monthly cap
  under Google's free allowance, across runs and machines. A lead whose
  business fails the check is REMOVED from the list (`LeadRepository.markRemoved`),
  never deleted -- every table of work for a lead cascades from it -- and can be
  put back from its page. Postgres caps a regular expression's repetition count
  at 255 and compiles a CHECK's pattern only when a non-null value arrives, so
  `{10,300}` applies cleanly and fails on the first real write; a migration
  test now rejects any count above 255.

- **The pipeline is `Business -> Lead -> BusinessProfile -> Analysis -> DemoSite`.**
  Research happens once and everything downstream should eventually read the
  sourced profile rather than independently going and looking. Analysis and
  demo generation still read the lead snapshot directly; migrating them is a
  deliberate step, not something to do in passing.

- **Nothing fetches a URL without `assertResearchableUrl`.** A website URL
  arrives from a publicly editable database, so pointing our server at it is an
  SSRF primitive unless constrained: http(s) only, no credentials, default
  ports, no private or link-local address, and DNS re-resolved with every
  redirect hop re-validated. Fetched page text is untrusted data forever -- it
  is stored as observations attributed to that page, and never concatenated
  into a model prompt as instructions.

- **Server Components read the repository; Client Components call the API.**
  A page renders by calling `getLeadRepository()` directly -- never by fetching
  its own API over HTTP, which is a pointless round trip to the same process.
  Interactivity (search, filters, status changes) lives in small Client
  Components that POST/PATCH to a route handler and then call
  `router.refresh()`, so the server stays the source of truth and the UI never
  shows a state the store has not confirmed. Do not make the page one large
  Client Component.

- **Server-only modules are enforced, not just conventional.** Any module that
  reads environment variables or secrets, talks to a database, or calls a
  third-party server API imports the `server-only` package at the top. That
  turns an accidental import from a Client Component into a build error. The
  `src/server/` folder is an organizational convention on top of that
  enforcement -- the folder name alone is not a security boundary.

## Conventions

- Path alias `@/*` -> `src/*`.
- Domain types live in `src/lib/types.ts` and are the shared contract between
  layers.
- Route handlers validate input with Zod before using it.
- Errors returned to the client are generic; details are logged server-side.
  Never leak provider error bodies (they can contain keys or quota info).
- Commit messages: short imperative subject line.

## Commands

- `npm run dev` — start the dev server
- `npm run build` — production build
- `npm run lint` — lint

## Next.js version notes

@AGENTS.md
