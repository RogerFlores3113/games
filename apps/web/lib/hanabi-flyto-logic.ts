import type { Rank, Suit } from "@games/rules";
import type { HistoryEntry } from "./hanabi-visual-logic";
import { liveHistoryEntries } from "./hanabi-live-history";

/**
 * D-21/D-23 boundary: pure event derivation, no DOM. `flyToEventsForTransition`
 * decides WHICH departing cards fly and WHERE — the component (FlyToLayer,
 * 06.1-13 Task 2) is the only place that turns an event into a ghost element.
 * "Live" is delegated entirely to `liveHistoryEntries` (the shared D-29
 * no-catch-up boundary, 06.1-04) so mount/refresh/reconnect never replay a
 * fly-to animation, matching the audio-cue selector's own contract.
 */
export interface FlyToEvent {
  cardId: string;
  seatId: string;
  suit: Suit;
  rank: Rank;
  destination: "stack" | "discard";
}

/**
 * D-21: one event per live play/misplay/discard history entry, in history
 * order. A successful play flies to its stack; a misplay or a plain discard
 * flies to the discard pile (misplayed cards are discarded by the engine).
 * Clue and draw entries never produce an event.
 *
 * Panel r1 (motion #1): the dragging player's own drop is no longer
 * suppressed. Their card now stays where it was dropped while the move is in
 * flight (see usePendingAction), so the confirming frame flies it from that
 * drop point into its exact slot instead of making it vanish.
 */
export function flyToEventsForTransition(
  prevHistory: readonly HistoryEntry[] | null,
  nextHistory: readonly HistoryEntry[],
): FlyToEvent[] {
  const liveEntries = liveHistoryEntries(prevHistory, nextHistory);
  const events: FlyToEvent[] = [];
  for (const entry of liveEntries) {
    if (entry.type !== "play" && entry.type !== "discard") continue;
    events.push({
      cardId: entry.cardId,
      seatId: entry.seatId,
      suit: entry.suit,
      rank: entry.rank,
      destination: entry.type === "play" && entry.success ? "stack" : "discard",
    });
  }
  return events;
}

/** The exact tile a flying card lands on: the stack's rank slot for a
 * successful play, the card's own discard tile otherwise. */
export function flyToTargetSelector(event: FlyToEvent): string {
  return event.destination === "stack"
    ? `[data-testid="played-stack-${event.suit}-card-${event.rank}"]`
    : `[data-testid="discard-tile-${event.cardId}"]`;
}

/** The whole pile, used when the exact tile is missing or clipped out of
 * view (a long discard pile in the compact strip). */
export function flyToFallbackSelector(event: FlyToEvent): string {
  return event.destination === "stack"
    ? `[data-testid="played-stack-${event.suit}"]`
    : '[data-testid="discard-pile"]';
}

/** Panel round 2: when a discard's own tile is not in the compact strip
 * (the pile overflowed and the tile sits behind the "+N older" badge), the
 * ghost lands on that badge instead of the whole pile. Stacks have none. */
export function flyToOverflowSelector(event: FlyToEvent): string | null {
  return event.destination === "discard" ? '[data-testid="discard-overflow"]' : null;
}

export interface GhostBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface GhostGeometry {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Translation of the top-left corner from source to destination. */
  dx: number;
  dy: number;
  /** End scale, so the ghost arrives at the destination tile's size. */
  scaleX: number;
  scaleY: number;
}

/**
 * Ghost placement in viewport pixels (the fly-to layer is `position:
 * fixed`, outside the board's CSS zoom, so rects are used as measured). The
 * ghost starts at the source card's exact size and scales to the
 * destination's, transformed from its top-left corner, so it no longer
 * shrinks to a fixed 48x64 at launch on a zoomed board.
 */
export function ghostGeometry(from: GhostBox, to: GhostBox): GhostGeometry {
  const width = Math.max(1, from.width);
  const height = Math.max(1, from.height);
  return {
    left: from.left,
    top: from.top,
    width,
    height,
    dx: to.left - from.left,
    dy: to.top - from.top,
    scaleX: to.width > 0 ? to.width / width : 1,
    scaleY: to.height > 0 ? to.height / height : 1,
  };
}

/** True when `inner` lies (within 1px) inside `outer`: used to detect a
 * discard tile clipped out of the compact strip. A zero-size rect is never
 * inside. */
export function boxInside(inner: GhostBox, outer: GhostBox): boolean {
  if (inner.width <= 0 || inner.height <= 0) return false;
  return (
    inner.left >= outer.left - 1 &&
    inner.top >= outer.top - 1 &&
    inner.left + inner.width <= outer.left + outer.width + 1 &&
    inner.top + inner.height <= outer.top + outer.height + 1
  );
}

/**
 * Panel round 2: the landing box when there is no exact tile to land on
 * (the "+N older" badge or a whole pile/stack container). The ghost keeps
 * the source card's aspect ratio, is centred in `container`, and never
 * grows: its scale is at most 1, so a ghost can no longer balloon to the
 * size of a whole container. A degenerate container leaves the ghost at its
 * source size, centred on it.
 */
export function fitGhostInto(from: GhostBox, container: GhostBox): GhostBox {
  const width = Math.max(1, from.width);
  const height = Math.max(1, from.height);
  const fit =
    container.width > 0 && container.height > 0
      ? Math.min(1, container.width / width, container.height / height)
      : 1;
  const w = width * fit;
  const h = height * fit;
  return {
    left: container.left + (container.width - w) / 2,
    top: container.top + (container.height - h) / 2,
    width: w,
    height: h,
  };
}
