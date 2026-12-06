"use client";

import {
  DEAL_IN_DELAY_MS,
  DEAL_IN_DURATION_MS,
  FLIP_DURATION_MS,
  FLIP_EASING,
  type FlipBox,
  type FlipOffset,
} from "../../lib/flip";

/**
 * The imperative half of the board's FLIP/arrival motion (panel r1, motion
 * #2/#3). Every function here is a no-op where the Web Animations API is
 * missing (server render, jsdom) and every animation is skipped under
 * `prefers-reduced-motion: reduce`, so elements simply sit at their final
 * place. No new dependency: `element.animate` only. A WAAPI animation never
 * writes inline style, so React's own `style` props are untouched once it
 * finishes.
 */

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function canAnimate(el: Element | null | undefined): el is HTMLElement {
  return el != null && typeof (el as HTMLElement).animate === "function";
}

/** An element's on-screen CENTRE, as a FlipBox. Centres (not top-left
 * corners) are compared so a card measured while lifted (scaled about its
 * centre) lines up with its unscaled resting box. */
export function boxOf(el: Element): FlipBox {
  const rect = el.getBoundingClientRect();
  return { left: rect.left + rect.width / 2, top: rect.top + rect.height / 2 };
}

/**
 * Cancels any CSS `transition` still running (or about to start) on `els`,
 * so the measurement taken right after reads each element's final resting
 * place, and so a `.drag-snap`/`.tile-shift` transition can never fight the
 * FLIP animation that replaces it (CSS transitions win the cascade over
 * WAAPI animations). Returns a function that hands the transitions back to
 * the stylesheet; call it once measuring is done. Setting the inline
 * `transition` to none and forcing a style read cancels a running transition
 * per spec; restoring it afterwards starts nothing, since no value changes.
 */
export function freezeTransitions(els: readonly HTMLElement[]): () => void {
  for (const el of els) el.style.transition = "none";
  // Force the style change to apply now, while transitions are off.
  if (els.length > 0) void els[0]!.getBoundingClientRect();
  return () => {
    for (const el of els) el.style.transition = "";
  };
}

/** Plays an element from `offset` (and optionally a lifted scale) back to
 * where it now sits. */
export function playFromOffset(el: HTMLElement, offset: FlipOffset | null, scaleFrom = 1): void {
  if (!canAnimate(el) || prefersReducedMotion()) return;
  if (offset === null && scaleFrom === 1) return;
  const dx = offset?.dx ?? 0;
  const dy = offset?.dy ?? 0;
  el.animate(
    [{ transform: `translate(${dx}px, ${dy}px) scale(${scaleFrom})` }, { transform: "none" }],
    { duration: FLIP_DURATION_MS, easing: FLIP_EASING },
  );
}

/** A freshly drawn own-hand card drops into its slot, just after the
 * departing card's ghost has left. */
export function playDealIn(el: HTMLElement): void {
  if (!canAnimate(el) || prefersReducedMotion()) return;
  el.animate(
    [
      { transform: "translateY(-14px) scale(0.9)", opacity: 0 },
      { transform: "none", opacity: 1 },
    ],
    { duration: DEAL_IN_DURATION_MS, delay: DEAL_IN_DELAY_MS, easing: FLIP_EASING, fill: "backwards" },
  );
}

/** Landing pulse duration; under reduced motion the same class shows a
 * static outline instead, held a little longer so it can be noticed. */
const LANDING_MS = 360;
const LANDING_REDUCED_MS = 800;

/**
 * A card that just arrived on a played stack or the discard pile gets a
 * short `.anim-card-land` pulse (globals.css). Class-based rather than
 * WAAPI, so the reduced-motion fallback (a static glow outline) lives in
 * the stylesheet with the rest of the board's motion rules. Returns a
 * cancel function that removes the class early.
 */
export function flashLanding(el: HTMLElement): () => void {
  el.classList.remove("anim-card-land");
  // Restart the animation if the class was still on from a previous landing.
  void el.offsetWidth;
  el.classList.add("anim-card-land");
  const timer = setTimeout(
    () => el.classList.remove("anim-card-land"),
    prefersReducedMotion() ? LANDING_REDUCED_MS : LANDING_MS,
  );
  return () => {
    clearTimeout(timer);
    el.classList.remove("anim-card-land");
  };
}
