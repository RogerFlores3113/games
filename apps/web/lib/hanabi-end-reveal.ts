import { useState } from "react";

/**
 * Panel round 2 (end screen): when the game ends LIVE, in front of the
 * players, the end screen waits this long so the last play, its fly-to and
 * the stack/fuse feedback can land before the modal covers the board, then
 * fades in. It appears at once on a mount or refresh of an already-ended
 * game, after a reconnect, and under prefers-reduced-motion (EndOverlay).
 */
export const END_REVEAL_DELAY_MS = 900;

export interface EndRevealSnapshot {
  ended: boolean;
  reconnecting: boolean;
}

/**
 * The reveal delay for the render where `next` is shown after `prev` (the
 * previous render's snapshot, `null` on mount). Only a transition from a
 * live, not-ended view to an ended one, with no reconnect on either side,
 * is a live end. Everything else, including mounting on an ended game
 * (refresh) and a resync that arrives already ended, is instant.
 */
export function endRevealDelayFor(prev: EndRevealSnapshot | null, next: EndRevealSnapshot): number {
  if (!next.ended || prev === null) return 0;
  if (prev.ended || prev.reconnecting || next.reconnecting) return 0;
  return END_REVEAL_DELAY_MS;
}

/**
 * Tracks the previous render's `{ ended, reconnecting }` (React's
 * store-previous-props-in-state pattern, no effects or refs read in render)
 * and returns the delay decided at the moment the game became ended. It is
 * kept while the game stays ended and reset to 0 once it is not.
 */
export function useEndRevealDelay(ended: boolean, reconnecting: boolean): number {
  const [state, setState] = useState<EndRevealSnapshot & { delay: number }>(() => ({
    ended,
    reconnecting,
    delay: 0,
  }));
  if (state.ended !== ended || state.reconnecting !== reconnecting) {
    const next = { ended, reconnecting };
    const delay = !ended ? 0 : state.ended ? state.delay : endRevealDelayFor(state, next);
    setState({ ...next, delay });
    return delay;
  }
  return state.delay;
}
