"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MutableRefObject, PointerEvent as ReactPointerEvent, RefObject } from "react";
import type { HanabiView } from "@games/rules";
import type { ActionContext } from "../../lib/hanabi-visual-logic";
import type { DropRequest, DropTarget, DropZones, Point } from "../../lib/hanabi-drag-logic";
import { applyPendingOrder, exceedsDragThreshold, requestForDrop, resolveDropTarget } from "../../lib/hanabi-drag-logic";
import { screenPxToBoardPx } from "../../lib/board-zoom";
import {
  arrivedIds,
  flipOffset,
  indexShifts,
  pitchFromLefts,
  subtractOffset,
  type FlipBox,
} from "../../lib/flip";
import { CARD_DRAG_SCALE, CARD_SENDING_SCALE } from "../../lib/hanabi-pending-action";
import { boxOf, freezeTransitions, playDealIn, playFromOffset } from "./flip-dom";

/** D-18/D-22: a stale optimistic reorder is discarded (falls back to the
 * server's own order) once this much time has passed without a confirming
 * frame arriving. */
const PENDING_ORDER_TIMEOUT_MS = 2000;

/** Panel r1: FLIP "first" boxes are only good for the commit right after
 * they were taken; anything older is discarded rather than animated from. */
const FLIP_FIRST_MAX_AGE_MS = 1000;

export interface DragState {
  cardId: string;
  offset: Point;
  target: DropTarget;
  /** DRAG-01/D-08: the current reorder drop index (from `target` when its
   * kind is "reorder"), surfaced directly on the drag state so callers don't
   * need to re-derive it from `target` themselves. `null` while hovering a
   * non-reorder zone or nothing at all. */
  dropIndex: number | null;
  /** DRAG-01/D-08: the measured on-screen slot pitch (in pixels, along the
   * hand's axis) derived from the already-registered slot rects — no new
   * measurement mechanism, no new listener. `null` when fewer than two
   * slots are registered (nothing to measure a pitch between). */
  slotPitchPx: number | null;
}

/** Panel r1 (motion #1): where a play/discard drop was released, handed to
 * the caller with the request so the card can stay there while the move is
 * in flight. `dropOffset` is in pre-zoom board px, the same space as
 * `DragState.offset`. */
export interface DropMeta {
  dropOffset: Point | null;
}

export interface UseHandDragOptions {
  game: HanabiView | null;
  ctx: ActionContext;
  onDropRequest: (request: DropRequest, meta: DropMeta) => void;
  /** UAT gaps 27/28: the board's current CSS `zoom` factor (see
   * `useBoardZoom`/`board-zoom.ts`) — required so every screen-pixel pointer
   * measurement this hook produces (drag offset, measured slot pitch) is run
   * through `screenPxToBoardPx` before it is handed to a caller that applies
   * it as a pre-zoom CSS value (a `translate()`/pixel style). Defaults to 1
   * (no-op) for existing callers/tests that predate zoom-awareness. */
  zoom?: number;
  /** room-store's `resyncEpoch`: the displayed-order baseline resets only
   * when it moves (a real resync), never on a resume "verify" blip, so a
   * live draw right after a verify still deals in. */
  resyncEpoch?: number;
}

export interface UseHandDragResult {
  dragState: DragState | null;
  pendingOrder: string[] | null;
  /** Panel r1 (motion #1): the on-screen rect of each card the viewer
   * dropped onto Play/Discard, as it sits held at the drop point. FlyToLayer
   * launches the confirming frame's ghost from here (and consumes the
   * entry); the caller deletes an entry whose move was refused. */
  dropOriginsRef: MutableRefObject<Map<string, DOMRect>>;
  registerSlot: (cardId: string, el: HTMLElement | null) => void;
  playZoneRef: RefObject<HTMLDivElement | null>;
  discardZoneRef: RefObject<HTMLDivElement | null>;
  onCardPointerDown: (cardId: string, event: ReactPointerEvent) => void;
}

/**
 * D-15/D-16/D-17/D-18/D-20/D-22: pointer-event own-hand drag. Every
 * legality/resolution decision routes through `hanabi-drag-logic.ts`'s pure
 * helpers (`resolveDropTarget`/`requestForDrop`) — this hook only tracks
 * pointer geometry and DOM refs, and calls `onDropRequest` exactly once per
 * completed drop (T-06.1-36). Nothing is sent on pointermove (D-18): the
 * hook never calls `onDropRequest` until pointerup resolves a target.
 */
export function useHandDrag({ game, ctx, onDropRequest, zoom = 1, resyncEpoch = 0 }: UseHandDragOptions): UseHandDragResult {
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [pendingOrder, setPendingOrder] = useState<string[] | null>(null);
  const dropOriginsRef = useRef<Map<string, DOMRect>>(new Map());
  const slotsRef = useRef<Map<string, HTMLElement>>(new Map());
  /** The last drag offset rendered, so a play/discard drop can be held
   * exactly where the pointer let go. */
  const lastOffsetRef = useRef<Point | null>(null);
  /** FLIP "first" boxes, captured just before a state change that reorders
   * the hand (a reorder drop, or an optimistic order being dropped). Read
   * and cleared by the layout effect after the reorder commits. */
  const flipFirstRef = useRef<Map<string, { slot: FlipBox; card: FlipBox | null }> | null>(null);
  /** When `flipFirstRef` was captured: boxes older than FLIP_FIRST_MAX_AGE_MS
   * are stale (the order change they were taken for never committed). */
  const flipFirstAtRef = useRef(0);
  /** The card the pointer was dragging when `flipFirstRef` was captured: it
   * settles from its lifted scale, not from 1. */
  const flipDraggedIdRef = useRef<string | null>(null);
  /** The hand order as last committed to the DOM; null on first render, and
   * ignored for the first commit after a resync, so neither ever replays a
   * deal-in or slide. */
  const displayedIdsRef = useRef<string[] | null>(null);
  const epochRef = useRef(resyncEpoch);
  const playZoneRef = useRef<HTMLDivElement | null>(null);
  const discardZoneRef = useRef<HTMLDivElement | null>(null);

  const startRef = useRef<Point | null>(null);
  const draggingCardIdRef = useRef<string | null>(null);
  const draggingActiveRef = useRef(false);
  const pendingOrderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // T-06.1-37/T-06.1-38: latest game/ctx/onDropRequest read via refs inside
  // the window-level pointer handlers (subscribed once, see the effect
  // below) so a fresh game frame or a reconnecting/ended flip is never
  // resolved against a stale closure.
  const gameRef = useRef(game);
  const ctxRef = useRef(ctx);
  const onDropRequestRef = useRef(onDropRequest);
  // UAT gaps 27/28: read via ref inside the window-level pointer handlers
  // for the same reason as game/ctx/onDropRequest above — a resize mid-drag
  // (which changes `zoom`, see useBoardZoom) must never resolve against a
  // stale zoom factor captured by the effect's closure.
  const zoomRef = useRef(zoom);
  useEffect(() => {
    gameRef.current = game;
  }, [game]);
  useEffect(() => {
    ctxRef.current = ctx;
  }, [ctx]);
  useEffect(() => {
    onDropRequestRef.current = onDropRequest;
  }, [onDropRequest]);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  const registerSlot = useCallback((cardId: string, el: HTMLElement | null) => {
    if (el === null) {
      slotsRef.current.delete(cardId);
    } else {
      slotsRef.current.set(cardId, el);
    }
  }, []);

  const clearPendingOrderTimer = useCallback(() => {
    if (pendingOrderTimerRef.current !== null) {
      clearTimeout(pendingOrderTimerRef.current);
      pendingOrderTimerRef.current = null;
    }
  }, []);

  // Panel r1 (motion #2): the hand order as it is committed this render.
  const displayedKey =
    game !== null ? applyPendingOrder(game.yourHand, pendingOrder).map((card) => card.id).join(",") : "";

  function cardElOf(slot: HTMLElement): HTMLElement | null {
    return slot.querySelector<HTMLElement>("[data-dragging]");
  }

  /** Panel r1 (motion #2): FLIP "first" — every slot's and card's current
   * on-screen box, INCLUDING the live drag and shift-aside transforms, so the
   * reorder that follows animates from where each tile visibly is. */
  function captureFlipFirst(draggedId: string | null): void {
    const first = new Map<string, { slot: FlipBox; card: FlipBox | null }>();
    for (const [id, slot] of slotsRef.current) {
      const card = cardElOf(slot);
      first.set(id, { slot: boxOf(slot), card: card !== null ? boxOf(card) : null });
    }
    flipFirstRef.current = first;
    flipFirstAtRef.current = Date.now();
    flipDraggedIdRef.current = draggedId;
  }

  function serverOrderKey(): string {
    return gameRef.current?.yourHand.map((card) => card.id).join(",") ?? "";
  }

  // D-22: clear the optimistic order whenever `game` changes identity (a new
  // server frame landed) — the server's own order is always authoritative.
  // Panel r1: if the server's order differs from what is on screen, capture
  // FLIP boxes first so the correction slides instead of jumping.
  useEffect(() => {
    if (pendingOrder !== null && displayedKey !== serverOrderKey()) captureFlipFirst(null);
    setPendingOrder(null);
    clearPendingOrderTimer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  /**
   * Panel r1 (motion #2/#3): FLIP after any change of the hand's on-screen
   * order. Runs after the DOM commit and before paint.
   * - A reorder drop (or a dropped optimistic order) captured "first" boxes:
   *   every slot slides from where it visibly was. The slot column (note
   *   row included) animates by the slot's own move; the card inside adds
   *   only the rest of its visible move (the drag offset, or the shift-aside
   *   gap), so the two compose into one motion. The `.drag-snap` and
   *   `.tile-shift` transitions are cancelled first, since they would
   *   otherwise start from the old transform on top of the new layout (the
   *   twitch) and would win over the animation in the cascade.
   * - A new server frame: a freshly drawn card deals in, and a card whose
   *   index changed (the endgame, where nothing is drawn) slides by its
   *   index change times the slot pitch.
   * Everything is skipped under prefers-reduced-motion (flip-dom.ts).
   */
  useLayoutEffect(() => {
    // The first view after a resync is a new baseline (the D-29
    // no-catch-up rule); a resume "verify" blip is not a resync.
    const resynced = epochRef.current !== resyncEpoch;
    epochRef.current = resyncEpoch;
    const prev = resynced ? null : displayedIdsRef.current;
    const ids = displayedKey === "" ? [] : displayedKey.split(",");
    // No game yet (the "Loading game…" render) counts as "nothing shown",
    // so the first real hand never deals in as if every card were new.
    displayedIdsRef.current = game === null ? null : ids;
    const first = Date.now() - flipFirstAtRef.current <= FLIP_FIRST_MAX_AGE_MS ? flipFirstRef.current : null;
    const draggedId = flipDraggedIdRef.current;
    flipFirstRef.current = null;
    flipDraggedIdRef.current = null;
    if (prev === null || ctx.reconnecting) return;
    const zoomNow = zoomRef.current;

    if (first !== null) {
      const entries = Array.from(slotsRef.current.entries()).map(([id, slot]) => {
        const card = cardElOf(slot);
        // A card held mid-send keeps its inline drop transform; leave it be.
        const movable = card !== null && card.dataset.sending !== "true" ? card : null;
        return { id, slot, card: movable };
      });
      const frozen: HTMLElement[] = [];
      for (const entry of entries) {
        if (entry.card === null) continue;
        frozen.push(entry.card);
        if (entry.card.parentElement !== null) frozen.push(entry.card.parentElement);
      }
      const thaw = freezeTransitions(frozen);
      const lasts = entries.map((entry) => ({
        ...entry,
        slotBox: boxOf(entry.slot),
        cardBox: entry.card !== null ? boxOf(entry.card) : null,
      }));
      thaw();
      for (const entry of lasts) {
        const firstBoxes = first.get(entry.id);
        if (firstBoxes === undefined) continue;
        const slotOffset = flipOffset(firstBoxes.slot, entry.slotBox, zoomNow);
        playFromOffset(entry.slot, slotOffset);
        if (entry.card !== null && entry.cardBox !== null && firstBoxes.card !== null) {
          const total = flipOffset(firstBoxes.card, entry.cardBox, zoomNow) ?? { dx: 0, dy: 0 };
          const inner = subtractOffset(total, slotOffset);
          playFromOffset(entry.card, inner, entry.id === draggedId ? CARD_DRAG_SCALE : 1);
        }
      }
      return;
    }

    const shifts = indexShifts(prev, ids);
    const arrived = arrivedIds(prev, ids);
    if (shifts.size === 0 && arrived.length === 0) return;
    if (shifts.size > 0) {
      const lefts: number[] = [];
      for (const id of ids) {
        const slot = slotsRef.current.get(id);
        if (slot !== undefined) lefts.push(slot.getBoundingClientRect().left);
      }
      const pitch = pitchFromLefts(lefts);
      if (pitch !== null) {
        for (const [id, shift] of shifts) {
          const slot = slotsRef.current.get(id);
          if (slot !== undefined) playFromOffset(slot, { dx: screenPxToBoardPx(shift * pitch, zoomNow), dy: 0 });
        }
      }
    }
    for (const id of arrived) {
      const slot = slotsRef.current.get(id);
      if (slot !== undefined) playDealIn(slot);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedKey, ctx.reconnecting, resyncEpoch]);

  useEffect(() => clearPendingOrderTimer, [clearPendingOrderTimer]);

  function buildZones(): DropZones {
    const slots = Array.from(slotsRef.current.entries()).map(([cardId, el]) => ({
      cardId,
      rect: el.getBoundingClientRect(),
    }));
    const play = playZoneRef.current !== null ? playZoneRef.current.getBoundingClientRect() : null;
    const discard = discardZoneRef.current !== null ? discardZoneRef.current.getBoundingClientRect() : null;
    return { slots, play, discard };
  }

  /** DRAG-01/D-08: derives the slot pitch from the already-registered slot
   * rects (sorted by their actual on-screen left edge, not registration
   * order, so a mid-drag Map insertion order never skews the measurement).
   * No new measurement mechanism, no new listener — reuses the rects
   * `buildZones` already collects for drop resolution.
   *
   * UAT gap 28: `rect.left` is a POST-zoom screen pixel (`getBoundingClientRect`),
   * but the caller (`Hand.tsx`'s `shiftOffsetsForDrag`) applies this pitch as
   * a pre-zoom `translateX` style — so the raw screen-pixel distance is
   * converted through `screenPxToBoardPx` before it leaves this hook. */
  function slotPitchFromZones(zones: DropZones): number | null {
    if (zones.slots.length < 2) return null;
    const lefts = zones.slots.map((slot) => slot.rect.left).sort((a, b) => a - b);
    return screenPxToBoardPx(lefts[1]! - lefts[0]!, zoomRef.current);
  }

  function endDrag(): void {
    startRef.current = null;
    draggingCardIdRef.current = null;
    draggingActiveRef.current = false;
    setDragState(null);
  }

  useEffect(() => {
    function handlePointerMove(event: PointerEvent): void {
      const cardId = draggingCardIdRef.current;
      const start = startRef.current;
      if (cardId === null || start === null) return;
      const point: Point = { x: event.clientX, y: event.clientY };
      if (!draggingActiveRef.current) {
        if (!exceedsDragThreshold(start, point)) return;
        draggingActiveRef.current = true;
      }
      const zones = buildZones();
      const target = resolveDropTarget(point, zones);
      // UAT gap 27: point/start are POST-zoom screen pixels (clientX/Y), but
      // this offset is applied as a pre-zoom `translate()` on the dragged
      // tile (OwnHandCard.tsx) — converted so the tile tracks the cursor
      // 1:1 on screen instead of travelling `zoom` times too far.
      const zoomNow = zoomRef.current;
      const offset = {
        x: screenPxToBoardPx(point.x - start.x, zoomNow),
        y: screenPxToBoardPx(point.y - start.y, zoomNow),
      };
      lastOffsetRef.current = offset;
      setDragState({
        cardId,
        offset,
        target,
        dropIndex: target.kind === "reorder" ? target.targetIndex : null,
        slotPitchPx: slotPitchFromZones(zones),
      });
    }

    function handlePointerUp(event: PointerEvent): void {
      const cardId = draggingCardIdRef.current;
      const wasActive = draggingActiveRef.current;
      const game = gameRef.current;
      if (cardId === null) return;

      if (!wasActive || game === null) {
        endDrag();
        return;
      }

      const point: Point = { x: event.clientX, y: event.clientY };
      const target = resolveDropTarget(point, buildZones());
      const handIds = game.yourHand.map((card) => card.id);
      const request = requestForDrop(target, cardId, handIds, game, ctxRef.current);

      if (request !== null) {
        let meta: DropMeta = { dropOffset: null };
        if (request.type === "reorder") {
          // Panel r1 (motion #2): FLIP "first", before the new order commits.
          captureFlipFirst(cardId);
          setPendingOrder(request.cardIds);
          clearPendingOrderTimer();
          pendingOrderTimerRef.current = setTimeout(() => {
            pendingOrderTimerRef.current = null;
            if (request.cardIds.join(",") !== serverOrderKey()) captureFlipFirst(null);
            setPendingOrder(null);
          }, PENDING_ORDER_TIMEOUT_MS);
        } else {
          // Panel r1 (motion #1): the card stays where it was let go while
          // the move is in flight. Record where that is on screen (scaled
          // from the lifted drag size to the held size, about the centre) so
          // the confirming frame's ghost launches from exactly there.
          const slot = slotsRef.current.get(cardId);
          const card = slot !== undefined ? cardElOf(slot) : null;
          if (card !== null && typeof DOMRect === "function") {
            const rect = card.getBoundingClientRect();
            const k = CARD_SENDING_SCALE / CARD_DRAG_SCALE;
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            dropOriginsRef.current.set(
              cardId,
              new DOMRect(cx - (rect.width * k) / 2, cy - (rect.height * k) / 2, rect.width * k, rect.height * k),
            );
          }
          meta = { dropOffset: lastOffsetRef.current };
        }
        // T-06.1-36: exactly one call per pointerup that resolves a request.
        onDropRequestRef.current(request, meta);
      }

      endDrag();
    }

    function handlePointerCancel(): void {
      endDrag();
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearPendingOrderTimer]);

  function onCardPointerDown(cardId: string, event: ReactPointerEvent): void {
    if (event.button !== 0) return;
    if (ctx.reconnecting || ctx.ended) return;
    startRef.current = { x: event.clientX, y: event.clientY };
    draggingCardIdRef.current = cardId;
    draggingActiveRef.current = false;
    lastOffsetRef.current = null;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  return {
    dragState,
    pendingOrder,
    dropOriginsRef,
    registerSlot,
    playZoneRef,
    discardZoneRef,
    onCardPointerDown,
  };
}
