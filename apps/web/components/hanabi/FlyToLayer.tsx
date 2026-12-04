"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import type { HanabiView } from "@games/rules";
import {
  boxInside,
  flyToEventsForTransition,
  fitGhostInto,
  flyToFallbackSelector,
  flyToOverflowSelector,
  flyToTargetSelector,
  ghostGeometry,
  type FlyToEvent,
  type GhostGeometry,
} from "../../lib/hanabi-flyto-logic";
import { FireworkCardFace } from "./FireworkCard";
import { flashLanding, prefersReducedMotion } from "./flip-dom";

export interface FlyToLayerProps {
  game: HanabiView;
  reconnecting: boolean;
  /** room-store's `resyncEpoch`: the baseline resets only when it moves (a
   * real resync), never on a resume "verify" blip. */
  resyncEpoch?: number;
  /** useHandDrag's `dropOriginsRef` (panel r1, motion #1): where the viewer's
   * own dropped card is held while its move is in flight. A ghost for that
   * card launches from there instead of from its old hand slot; consumed
   * entries are removed here. */
  dropOrigins: MutableRefObject<Map<string, DOMRect>>;
}

interface Ghost {
  key: string;
  event: FlyToEvent;
  geometry: GhostGeometry;
  /** The exact tile the ghost lands on, hidden until it does; null when
   * only the pile could be found (nothing is hidden or pulsed then). */
  destEl: HTMLElement | null;
}

/** Flight time (matches `.fly-to-ghost-land` in globals.css). The landing
 * sound cues wait this long too (useHanabiAudio). */
export const GHOST_FLIGHT_MS = 380;
const GHOST_LIFETIME_MS = GHOST_FLIGHT_MS + 20;

/** D-21/D-23/T-06.1-40: a departing card's ghost, mounted at its source
 * rect and transitioned (CSS, `.fly-to-ghost-land`) onto its destination
 * tile on the next animation frame, then removed when it lands. The removal
 * timer is cleared on unmount so no ghost accumulates past a component tree
 * teardown (T-06.1-40). Panel r1 (motion #3): the ghost keeps its source
 * size, scales to the destination tile, stays opaque and lands on the exact
 * tile, which only then appears and pulses. */
function GhostCard({ ghost, onDone }: { ghost: Ghost; onDone: (ghost: Ghost) => void }) {
  const [moved, setMoved] = useState(false);
  const { geometry } = ghost;

  useEffect(() => {
    const raf = requestAnimationFrame(() => setMoved(true));
    const timer = setTimeout(() => onDone(ghost), GHOST_LIFETIME_MS);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ghost.key]);

  return (
    <span
      data-testid="fly-to-ghost"
      className="fly-to-ghost fly-to-ghost-land absolute"
      style={{
        left: geometry.left,
        top: geometry.top,
        width: geometry.width,
        height: geometry.height,
        transformOrigin: "0 0",
        transform: moved
          ? `translate(${geometry.dx}px, ${geometry.dy}px) scale(${geometry.scaleX}, ${geometry.scaleY})`
          : "translate(0px, 0px)",
      }}
    >
      {/* D-23/T-06.1-39: identity comes only from the public history entry
          — never own-hand DOM. exposeSuit stays false (history already made
          this card's identity public; no need for the identity data-glyph
          marker this component doesn't otherwise use). */}
      <FireworkCardFace
        suit={ghost.event.suit}
        rank={ghost.event.rank}
        width={Math.round(geometry.width)}
        height={Math.round(geometry.height)}
      />
    </span>
  );
}

/** The exact landing tile for an event, if it exists and is visible (a
 * discard tile clipped out of the compact strip does not count), plus the
 * rect to fly to. Panel round 2: with no exact tile, a discard aims at the
 * "+N older" badge when the pile has overflowed, else the whole pile/stack;
 * either way `el` is null and the caller fits the ghost INTO that rect
 * (`fitGhostInto`) rather than scaling it up to fill it. */
function resolveDestination(event: FlyToEvent): { el: HTMLElement | null; rect: DOMRect } | null {
  const fallback = document.querySelector<HTMLElement>(flyToFallbackSelector(event));
  const exact = document.querySelector<HTMLElement>(flyToTargetSelector(event));
  if (exact !== null) {
    const rect = exact.getBoundingClientRect();
    const container =
      event.destination === "discard" && fallback !== null ? fallback.getBoundingClientRect() : null;
    if (container === null || boxInside(rect, container)) return { el: exact, rect };
  }
  const overflowSelector = flyToOverflowSelector(event);
  const overflow = overflowSelector !== null ? document.querySelector<HTMLElement>(overflowSelector) : null;
  if (overflow !== null) {
    const rect = overflow.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return { el: null, rect };
  }
  if (fallback === null) return null;
  return { el: null, rect: fallback.getBoundingClientRect() };
}

/**
 * D-21/D-23: a fixed, pointer-events-none overlay that flies a departing
 * card's ghost from where it was (a teammate's slot, or the viewer's own
 * drop point / slot) onto its exact played-stack slot or discard tile, for
 * every player including the one who moved (panel r1 removed the dragger
 * exception). Renders no flow height (UI-11 1280x720 no-scroll fit has
 * ~1px of headroom) and never replays on load/reconnect/catch-up (D-29
 * analogue): the baseline is `null` until the first non-reconnecting
 * commit, and the first commit after a real resync (`resyncEpoch` moved) is
 * a new baseline, never a transition. A resume "verify" blip does not touch
 * the baseline, so the next live move after it still flies. Under
 * prefers-reduced-motion no ghost flies; the arrived tile shows a static
 * glow outline instead (`.anim-card-land`'s reduced-motion rule).
 */
export function FlyToLayer({ game, reconnecting, resyncEpoch = 0, dropOrigins }: FlyToLayerProps) {
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const rectsRef = useRef<Map<string, DOMRect>>(new Map());
  const prevHistoryRef = useRef<HanabiView["history"] | null>(null);
  const epochRef = useRef(resyncEpoch);
  /** Per in-flight ghost: restores its hidden destination tile. Run on
   * landing, or on unmount so nothing is ever left hidden. */
  const cleanupsRef = useRef<Map<string, () => void>>(new Map());

  const land = useCallback((ghost: Ghost) => {
    setGhosts((prev) => prev.filter((g) => g.key !== ghost.key));
    cleanupsRef.current.get(ghost.key)?.();
    cleanupsRef.current.delete(ghost.key);
    if (ghost.destEl !== null && ghost.destEl.isConnected) flashLanding(ghost.destEl);
  }, []);

  useEffect(() => {
    const cleanups = cleanupsRef.current;
    return () => {
      for (const cleanup of cleanups.values()) cleanup();
      cleanups.clear();
    };
  }, []);

  useLayoutEffect(() => {
    const resynced = epochRef.current !== resyncEpoch;
    epochRef.current = resyncEpoch;
    const prevHistory = resynced ? null : prevHistoryRef.current;

    if (!reconnecting && prevHistory !== null) {
      const events = flyToEventsForTransition(prevHistory, game.history);
      if (events.length > 0) {
        const reduceMotion = prefersReducedMotion();
        const newGhosts: Ghost[] = [];
        for (const event of events) {
          const origin = dropOrigins.current.get(event.cardId);
          dropOrigins.current.delete(event.cardId);
          const dest = resolveDestination(event);
          if (dest === null) continue;
          if (reduceMotion) {
            if (dest.el !== null) flashLanding(dest.el);
            continue;
          }
          const from = origin ?? rectsRef.current.get(event.cardId);
          if (!from) continue;
          const key = `${event.cardId}-${prevHistory.length}`;
          if (dest.el !== null) {
            // The tile is already in the DOM (the server view committed it);
            // keep it hidden until the ghost lands on it.
            const el = dest.el;
            el.style.visibility = "hidden";
            cleanupsRef.current.set(key, () => {
              el.style.visibility = "";
            });
          }
          const landing = dest.el !== null ? dest.rect : fitGhostInto(from, dest.rect);
          newGhosts.push({ key, event, geometry: ghostGeometry(from, landing), destEl: dest.el });
        }
        if (newGhosts.length > 0) {
          setGhosts((prev) => [...prev, ...newGhosts]);
        }
      }
    }

    // Re-snapshot every own/teammate card for the NEXT transition's source
    // rects — must happen every commit, not just live ones, so the rect
    // captured is always "where the card was just before it left". An own
    // slot is measured by its card tile, not the whole column (which also
    // holds the note row).
    const nextRects = new Map<string, DOMRect>();
    document.querySelectorAll<HTMLElement>("[data-card-id]").forEach((el) => {
      const id = el.getAttribute("data-card-id");
      const tile = el.querySelector<HTMLElement>("[data-dragging]") ?? el;
      if (id) nextRects.set(id, tile.getBoundingClientRect());
    });
    document.querySelectorAll<HTMLElement>('[data-testid^="other-hand-card-"]').forEach((el) => {
      const testid = el.getAttribute("data-testid") ?? "";
      const id = testid.slice("other-hand-card-".length);
      if (id) nextRects.set(id, el.getBoundingClientRect());
    });
    rectsRef.current = nextRects;
    prevHistoryRef.current = game.history;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  return (
    <div data-testid="fly-to-layer" aria-hidden="true" className="pointer-events-none fixed inset-0 z-20">
      {ghosts.map((ghost) => (
        <GhostCard key={ghost.key} ghost={ghost} onDone={land} />
      ))}
    </div>
  );
}
