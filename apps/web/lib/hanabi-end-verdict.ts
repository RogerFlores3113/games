/**
 * The end screen's one-line verdict. Display copy only: the band itself
 * comes from the engine's `scoreBand` (via `bandForView`), and this module
 * never re-derives a band from the score. Every line starts with the band
 * word so the band stays visible, and the rest is the box game's own
 * "how did the crowd take it" flavour.
 *
 * An unknown band (a future engine band this map has not caught up with)
 * falls back to the band word alone, never to an empty line.
 */
const VERDICT_BY_BAND: Readonly<Record<string, string>> = {
  "Oh no!": "Oh no! Not a single firework went up.",
  Horrible: "Horrible. The crowd booed.",
  Poor: "Poor. A smattering of polite applause.",
  Decent: "Decent. A fine show, soon forgotten.",
  Excellent: "Excellent. The crowd loved it.",
  Extraordinary: "Extraordinary. They'll talk about this one for years.",
  Legendary: "Legendary. The crowd is speechless.",
};

export function endVerdictFor(band: string): string {
  return VERDICT_BY_BAND[band] ?? band;
}
