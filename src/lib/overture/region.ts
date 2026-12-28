/**
 * How Overture spells a province or state on an address.
 *
 * It used to be the bare code ("QC"). From the 2026-11-18 release most rows
 * carry the full ISO 3166-2 code ("CA-QC") while some still carry the bare
 * one, inside the same file. An exact match on "QC" then kept about 2% of
 * Montreal, and the weekly refresh stopped at its safety check for six weeks.
 * Both spellings name the same province, so both are accepted.
 *
 * The codes go into a SQL string, so anything that is not a plain code is
 * refused rather than escaped. Pure.
 */
export function overtureRegionCodes(country: string, subdivision: string): string[] {
  if (!/^[A-Z]{2}$/.test(country) || !/^[A-Z0-9]{1,3}$/.test(subdivision)) {
    throw new Error(`Unusable region code: ${country}:${subdivision}.`);
  }
  return [subdivision, `${country}-${subdivision}`];
}

/** The SQL condition that an Overture place's first address is in a region. */
export function overtureRegionCondition(country: string, subdivision: string): string {
  const codes = overtureRegionCodes(country, subdivision)
    .map((code) => `'${code}'`)
    .join(", ");
  return `addresses[1].country = '${country}' AND addresses[1].region IN (${codes})`;
}
