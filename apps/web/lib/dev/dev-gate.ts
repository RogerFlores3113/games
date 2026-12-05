export function devPanelEnabled(env: {
  NODE_ENV?: string;
  NEXT_PUBLIC_DEV_MODE?: string;
}): boolean {
  return env.NODE_ENV === "development" || env.NEXT_PUBLIC_DEV_MODE === "1";
}

// The same test as `devPanelEnabled`, written as two literal comparisons so
// Next inlines both env reads (next.config.ts defines NEXT_PUBLIC_DEV_MODE
// even when unset) and the bundler folds this to `false` in a production
// build, dropping every `DEV_PANEL_ENABLED ? import(...) : null` branch.
// dev-gate.test.ts pins that the two stay the same test.
export const DEV_PANEL_ENABLED = process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_DEV_MODE === "1";
