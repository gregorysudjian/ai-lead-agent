/**
 * What to call the engine that wrote an analysis or a demo, on screen.
 *
 * The provider named "mock" is the rule-based engine the app really runs on,
 * so "Mock" would tell a visitor the result is fake. The stored name does not
 * change; only the wording does. An unknown name is shown as it is rather than
 * guessed at, so a stored record is never mislabelled.
 */
const ENGINE_LABELS: Record<string, string> = {
  mock: "Rule-based",
  anthropic: "Claude (Anthropic)",
};

export function engineLabel(name: string): string {
  return ENGINE_LABELS[name] ?? name;
}
