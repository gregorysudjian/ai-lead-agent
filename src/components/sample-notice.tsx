/** Says plainly that what a guest is looking at was made up. */
export function SampleNotice({ what }: { what: string }) {
  return (
    <p
      role="note"
      className="rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200"
    >
      <span className="font-semibold">Sample data.</span> {what} The operator&rsquo;s real ones are
      private and are not sent to this page.
    </p>
  );
}
