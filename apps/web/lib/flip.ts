import { screenPxToBoardPx } from "./board-zoom";

/**
 * Pure geometry for FLIP ("First, Last, Invert, Play") reorder motion (panel
 * r1, motion #2). The DOM side (`components/hanabi/flip-dom.ts`) measures
 * rects and runs `element.animate`; everything that can be decided without a
 * DOM lives here so it is testable.
 *
 * All rects are post-zoom screen pixels (`getBoundingClientRect`); every
 * offset returned is converted to pre-zoom board pixels through
 * `screenPxToBoardPx`, because it is applied as a `translate()` inside the
 * board's CSS-`zoom`ed wrapper (UAT gaps 27/28).
 */

export interface FlipBox {
  left: number;
  top: number;
}

export interface FlipOffset {
  dx: number;
  dy: number;
}

/** Below this (board px) an element is treated as not having moved. */
export const FLIP_MIN_PX = 0.5;

/** Reorder settle: a short ease-out, matching the board's 150ms snap feel. */
export const FLIP_DURATION_MS = 180;
export const FLIP_EASING = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/** A newly dealt own-hand card drops in after the departing ghost leaves. */
export const DEAL_IN_DURATION_MS = 240;
export const DEAL_IN_DELAY_MS = 160;

/** The inverse offset (first minus last) for one element, in board px, or
 * null when it did not move far enough to animate. */
export function flipOffset(first: FlipBox, last: FlipBox, zoom: number): FlipOffset | null {
  const dx = screenPxToBoardPx(first.left - last.left, zoom);
  const dy = screenPxToBoardPx(first.top - last.top, zoom);
  if (Math.abs(dx) < FLIP_MIN_PX && Math.abs(dy) < FLIP_MIN_PX) return null;
  return { dx, dy };
}

/** `flipOffset` for every id present in both maps. Ids only in one map
 * (a card that arrived or left) are skipped. */
export function flipOffsets(
  first: ReadonlyMap<string, FlipBox>,
  last: ReadonlyMap<string, FlipBox>,
  zoom: number,
): Map<string, FlipOffset> {
  const out = new Map<string, FlipOffset>();
  for (const [id, lastBox] of last) {
    const firstBox = first.get(id);
    if (firstBox === undefined) continue;
    const offset = flipOffset(firstBox, lastBox, zoom);
    if (offset !== null) out.set(id, offset);
  }
  return out;
}

/** Subtracts `inner` from `outer` — the part of a card's visual move its
 * slot's own animation does not already cover (the two compose, since the
 * card sits inside the slot). Null when the remainder is negligible. */
export function subtractOffset(outer: FlipOffset, inner: FlipOffset | null): FlipOffset | null {
  const dx = outer.dx - (inner?.dx ?? 0);
  const dy = outer.dy - (inner?.dy ?? 0);
  if (Math.abs(dx) < FLIP_MIN_PX && Math.abs(dy) < FLIP_MIN_PX) return null;
  return { dx, dy };
}

/**
 * Ids in `next` that were not in `prev`. `prev === null` (first view after
 * mount, refresh or reconnect) yields none, so a refresh never replays a
 * deal-in (the D-29 no-catch-up rule).
 */
export function arrivedIds(prev: readonly string[] | null, next: readonly string[]): string[] {
  if (prev === null) return [];
  const before = new Set(prev);
  return next.filter((id) => !before.has(id));
}

/**
 * For ids present in both orders whose index changed, how many slots each
 * moved (old index minus new index — positive means it came from the right
 * of where it now sits). `prev === null` yields none.
 */
export function indexShifts(prev: readonly string[] | null, next: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  if (prev === null) return out;
  const before = new Map(prev.map((id, index) => [id, index]));
  next.forEach((id, index) => {
    const oldIndex = before.get(id);
    if (oldIndex !== undefined && oldIndex !== index) out.set(id, oldIndex - index);
  });
  return out;
}

/** The slot pitch (screen px) along x from a list of slot left edges, or
 * null when fewer than two slots exist. */
export function pitchFromLefts(lefts: readonly number[]): number | null {
  if (lefts.length < 2) return null;
  const sorted = [...lefts].sort((a, b) => a - b);
  return sorted[1]! - sorted[0]!;
}
