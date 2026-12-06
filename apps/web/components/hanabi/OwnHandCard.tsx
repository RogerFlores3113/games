import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import type { CardFacts } from "../../lib/hanabi-visual-logic";
import { cluePulseColorFor, hintDisplayFor } from "../../lib/hanabi-hint-logic";
import { DEFAULT_TILE_COLOR_CSS } from "../../lib/tile-color-pref";
import { BOARD_LAYER, CARD_LAYER } from "../../lib/hanabi-layers";
import { CARD_DRAG_SCALE, CARD_SENDING_SCALE } from "../../lib/hanabi-pending-action";
import { FireworkCardBack } from "./FireworkCard";
import { OwnHintIndicator } from "./HintIndicator";

export interface OwnHandCardProps {
  facts: CardFacts;
  slotNumber: number;
  justClued: boolean;
  disabled: boolean;
  /** HAND-02 (owner request, 2026-09-19): the visible Play/Discard buttons
   * and click-to-select were removed — dragging the tile onto the Play/
   * Discard zone is the primary path, and this is the keyboard fallback: a
   * focused tile calls back with "play" or "discard" on P/D, routed by the
   * caller through the exact same act()/legality gate a drag uses (an
   * illegal key press is a no-op, never a bypass). */
  onKeyAction: (action: "play" | "discard") => void;
  /** D-15/D-20: pointer-drag visuals only — no card identity involved. */
  dragging: boolean;
  dragOffset: { x: number; y: number } | null;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  /** HINT-03/D-05: whether this card's hint overlay should currently render
   * (the "keep hints visible" toggle's derived per-card visibility). */
  hintsVisible: boolean;
  /** Keep-hints-visible preference (D-05/HINT-03): while on, the overlay
   * shows every clue this card has received rather than only the latest. */
  accumulateHints?: boolean;
  /** TILE-03/D-13: the viewer's personal tile-colour preference — a
   * `var(--color-*)`/`color-mix(...)` CSS value, never a raw hex literal.
   * Defaults to the slate preset so callers not yet wired to the picker
   * still compile and render the unchanged look. */
  tileColor?: string;
  /** DRAG-01/D-08: the drop-gap shift-aside offset (pixels, from
   * `shiftOffsetsForDrag`) applied to the slot wrapper — composed with, not
   * replacing, the drag-follow transform on the card itself below. Defaults
   * to 0 (no-op) for callers not mid-drag. */
  shiftOffsetPx?: number;
  /** Panel r1 (motion #1): this card's play/discard is in flight. It stays
   * where it was dropped (`sendingOffset`, pre-zoom px; null for a P/D key
   * press, which holds it in its slot), set down slightly below rest scale
   * with a soft breathing glow, until the server's next view resolves it. */
  sending?: boolean;
  sendingOffset?: { x: number; y: number } | null;
  /** Panel r1 (motion #1): the move was refused or lost and the card is
   * sliding home; plays a short shake alongside the `drag-snap` return. */
  returning?: boolean;
}

// UI-SPEC targets 72x100 for a 5-suit hand; widened here to 88x112 (06.1-03
// deviation, carried forward) so the marks zone above still fits Rainbow/
// Black's 6-suit candidate strip without wrapping.
// 06.1-09 deviation: further reduced 112 -> 100 (UI-11 fit regression once
// the 28px/20px marks-zone band was added above every own-hand card) — see
// that plan's SUMMARY.
// 06.2-02 deviation ledger: these two constants are now duplicated in
// apps/web/lib/layout-budget.ts (OWN_CARD_HEIGHT_PX) as the single named
// height source for later plans; this file's own CARD_WIDTH/CARD_HEIGHT
// stay local render constants, not re-imported, since layout-budget.ts's
// own comment defers that consolidation to whichever later plan first needs
// to import the value rather than just assert it.
// fix(06.2): exported so Hand.tsx can size the note-row above each card to
// match (UI-11) — an unconstrained `w-full` note input was inheriting the
// browser's ~200px default text-input width instead of the card's own 88px,
// which silently widened every own-hand slot and starved the controls row of
// the horizontal space it needed to sit beside the hand instead of wrapping
// under it.
export const CARD_WIDTH = 88;
const CARD_HEIGHT = 100;

const DEFAULT_TILE_COLOR = DEFAULT_TILE_COLOR_CSS;

/**
 * The one load-bearing rule this file must never violate: a card in the
 * viewer's own hand renders NO identity signal — no suit, no rank, no
 * colour derived from either, no placeholder glyph hinting at either. Its
 * only permitted content is the identical neutral card back (D-10, owner-
 * approved picture-frame art), its slot position, and its own hint overlay
 * (HINT-01/02, derived only from `facts.positiveClues` — never from a real,
 * still-hidden suit/rank). The server already guarantees the identity
 * fields are absent from a hidden card view; this component structurally
 * cannot reintroduce that signal, because it accepts only
 * `facts: CardFacts` — a type with no suit/rank fields — never the card
 * object itself (D-15). The automatic clue-mark pip band is gone (HINT-04)
 * — hints now render on the tile itself via `OwnHintIndicator`.
 *
 * UAT gap 7 (06.2-17): the tile-colour overlay span below is painted from
 * `tileColor`, a personal preference string, alone — never from `facts` or
 * any derived signal — so it carries no identity information either.
 */
export function OwnHandCard({
  facts,
  slotNumber,
  justClued,
  disabled,
  onKeyAction,
  dragging,
  dragOffset,
  onPointerDown,
  hintsVisible,
  accumulateHints = false,
  tileColor = DEFAULT_TILE_COLOR,
  shiftOffsetPx = 0,
  sending = false,
  sendingOffset = null,
  returning = false,
}: OwnHandCardProps) {
  const hints = hintDisplayFor(facts, { accumulate: accumulateHints });
  const hasHints = hintsVisible && (hints.colorHints.length > 0 || hints.numberHints.length > 0);

  // TILE-01/D-12: a tile is a raised, opaque object distinct from the board
  // beneath it — a downward drop-shadow. UAT gap 35: the Phase 6
  // luminosity frame this shadow used to compose with is deleted entirely
  // — a card's border/box-shadow is now a fixed, non-clue-driven constant;
  // the only clue-driven visual lives in `OwnHintIndicator` below.
  const tileBorder = "1px solid var(--color-border)";
  const tileShadow = "0 2px 4px var(--color-tile-shadow)";

  // D-20: while dragging, the card lifts (elevated shadow + slight scale)
  // and tracks the pointer via a translate transform; releasing outside a
  // drop zone animates back to the slot through the `drag-snap` transition
  // (D-15) rather than an instant jump. `pointer-events: none` on the
  // moving layer keeps hit-testing on the zones beneath it during the drag.
  // Panel r1 (motion #1): a sending card holds its drop point; going from
  // dragging to sending keeps `drag-snap` on, so it settles from the lifted
  // scale to the held scale in place rather than snapping home.
  const dragTransform =
    dragging && dragOffset
      ? `translate(${dragOffset.x}px, ${dragOffset.y}px) scale(${CARD_DRAG_SCALE})`
      : sending
        ? `translate(${sendingOffset?.x ?? 0}px, ${sendingOffset?.y ?? 0}px) scale(${CARD_SENDING_SCALE})`
        : undefined;
  const lifted = dragging || sending;

  // DRAG-01/D-08: the shift-aside preview lives on a separate wrapper layer
  // from the drag-follow transform above — `.tile-shift` (globals.css) gives
  // it the same 150ms ease-out timing (and prefers-reduced-motion static
  // pairing) as the rest of this file's motion, composed with rather than
  // replacing the button's own dragTransform. A shift-in-flight wrapper adds
  // no flow height/width of its own (inline-block, sized to its button
  // child) — UI-11's zero-slack 1280x720 fit depends on that.

  // HAND-02 (owner request, 2026-09-19): the ONLY surviving way to play/
  // discard an own-hand tile with a keyboard (no visible button exists any
  // more) — P plays, D discards, dispatched through the caller's own
  // legality gate (`onKeyAction`), so an illegal key press is silently a
  // no-op exactly like an illegal drag drop. Case-insensitive (`key`
  // already lowercased below) so Caps Lock/Shift don't defeat the shortcut.
  function handleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>): void {
    if (disabled) return;
    const key = event.key.toLowerCase();
    if (key === "p") {
      event.preventDefault();
      onKeyAction("play");
    } else if (key === "d") {
      event.preventDefault();
      onKeyAction("discard");
    }
  }

  return (
    <div
      className="tile-shift inline-block"
      style={{ transform: shiftOffsetPx !== 0 ? `translateX(${shiftOffsetPx}px)` : undefined }}
    >
    <button
      type="button"
      data-testid={`own-hand-slot-${slotNumber}`}
      data-just-clued={String(justClued)}
      data-dragging={String(dragging)}
      data-sending={String(sending)}
      data-hints={String(hasHints)}
      // HAND-02: no visible affordance names these shortcuts, but a
      // screen-reader/AT user tabbing to a tile can discover them here.
      aria-keyshortcuts="p d"
      disabled={disabled}
      onPointerDown={onPointerDown}
      onKeyDown={handleKeyDown}
      className={
        "relative inline-flex align-top flex-col items-center justify-center rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] disabled:cursor-not-allowed" +
        (dragging ? " cursor-grabbing" : " cursor-grab") +
        (dragging ? "" : " drag-snap") +
        (sending ? " card-sending" : "") +
        (returning ? " anim-card-reject" : "")
      }
      style={{
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        minHeight: "var(--size-touch-min)",
        minWidth: "var(--size-touch-min)",
        backgroundColor: "var(--color-surface)",
        border: tileBorder,
        boxShadow: dragging ? "0 8px 24px 0 rgba(0, 0, 0, 0.5), " + tileShadow : tileShadow,
        touchAction: "none",
        transform: dragTransform,
        zIndex: lifted || returning ? BOARD_LAYER.heldCard : undefined,
        pointerEvents: lifted ? "none" : undefined,
        // Own stacking context (lib/hanabi-layers.ts): the CARD_LAYER
        // z-indexes below order this tile's layers only.
        isolation: "isolate",
      }}
    >
      <span
        className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-md"
        style={{ zIndex: CARD_LAYER.art }}
      >
        <FireworkCardBack width={CARD_WIDTH} height={CARD_HEIGHT} />
      </span>

      {/* UAT gap 7 (06.2-17): testid deliberately does NOT start with
          "own-hand-slot-" — several existing selectors/helpers do a prefix
          match on that exact string (e.g. e2e's OWN_HAND_SLOT_SELECTOR) to
          find the slot's own card-back element; a testid starting with that
          prefix would silently double-match and corrupt those counts. */}
      <span
        aria-hidden="true"
        data-testid={`tile-color-overlay-own-hand-slot-${slotNumber}`}
        className="pointer-events-none absolute inset-0 rounded-md"
        style={{ backgroundColor: tileColor, zIndex: CARD_LAYER.tint }}
      />

      <OwnHintIndicator
        facts={facts}
        visible={hintsVisible}
        width={CARD_WIDTH}
        height={CARD_HEIGHT}
        accumulate={accumulateHints}
        testId={`own-hand-slot-${slotNumber}-hints`}
      />

      {/* The slot index used to be a "Slot N" chip in the middle of the
          card, the most prominent thing on it, competing with the clue
          marks. It is now a small muted index in the top-right corner (the
          hint glyph chip is top-centre, the clue numeral bottom-right).
          The sr-only "Slot " keeps the button's accessible name "Slot N".
          Its testid must NOT start with "own-hand-slot-" (see the tint
          overlay's note above): prefix selectors would double-match it. */}
      <span
        data-testid={`slot-index-own-hand-slot-${slotNumber}`}
        className="pointer-events-none absolute rounded font-semibold"
        style={{
          top: 3,
          right: 5,
          fontSize: 11,
          lineHeight: "14px",
          color: "var(--color-text-muted)",
          zIndex: CARD_LAYER.label,
        }}
      >
        <span className="sr-only">Slot </span>
        {slotNumber}
      </span>

      {justClued && (
        <span
          aria-hidden="true"
          data-testid={`clue-pulse-own-hand-slot-${slotNumber}`}
          className="anim-clue-touch pointer-events-none absolute inset-0 rounded-md"
          style={{ "--clue-pulse-color": cluePulseColorFor(facts), zIndex: CARD_LAYER.pulse } as CSSProperties}
        />
      )}
    </button>
    </div>
  );
}
