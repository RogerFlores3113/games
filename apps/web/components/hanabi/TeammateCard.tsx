import { useContext, type CSSProperties } from "react";
import type { Clue, HanabiCardView, HanabiView } from "@games/rules";
import { clueTouchCountForTarget, clueTouchIdsForTarget, colorClueOptionsFor } from "../../lib/hanabi-board-logic";
import { disabledReasonFor, type ActionContext } from "../../lib/hanabi-visual-logic";
import { cluePulseColorFor, hintDisplayFor } from "../../lib/hanabi-hint-logic";
import { burstKeepClearFor, SUIT_VISUALS } from "../../lib/suit-visuals";
import { DEFAULT_TILE_COLOR_CSS } from "../../lib/tile-color-pref";
import { CARD_LAYER } from "../../lib/hanabi-layers";
import { CluePopover, CluePreviewContext } from "./CluePopover";
import { FireworkCardBack, FireworkCardFace } from "./FireworkCard";
import { TeammateHintIndicator } from "./HintIndicator";

export interface TeammateCardProps {
  card: HanabiCardView;
  /** UAT gap 16: the seat this card belongs to — the implicit clue target
   * when the quick-clue popover sends a clue. */
  seatId: string;
  game: HanabiView;
  ctx: ActionContext;
  justClued: boolean;
  /** UAT gap 16: whether THIS card's own quick-clue popover is open. Only
   * one tile's popover is ever open at once — the caller owns that single
   * piece of state. */
  open: boolean;
  onToggle: () => void;
  onGiveClue: (clue: Clue) => void;
  /** HINT-03/D-05: whether this card's hint overlay should currently render. */
  hintsVisible: boolean;
  /** Keep-hints-visible preference (D-05/HINT-03): while on, the overlay
   * shows every clue this card has received rather than only the latest. */
  accumulateHints?: boolean;
  /** TILE-03/D-13: the viewer's personal tile-colour preference. Defaults to
   * the slate preset so callers not yet wired to the picker still compile. */
  tileColor?: string;
}

// UI-SPEC targets 56x78 for a 5-suit hand; widened to 64x84 here (06.1-03
// deviation, carried forward) so the marks zone above still fits Rainbow/
// Black's 6-suit candidate strip without wrapping.
// 06.1-09 deviation: further reduced 84 -> 78 (UI-11 fit regression once the
// 28px marks-zone band was added above every teammate card) — see that
// plan's SUMMARY.
const CARD_WIDTH = 64;
const CARD_HEIGHT = 78;

const DEFAULT_TILE_COLOR = DEFAULT_TILE_COLOR_CSS;

/** The tile button's own border width (the face overflows it by this much
 * on every side, centred by the button's flex box). */
const TILE_BORDER_PX = 1;

/**
 * D-08/D-09/D-12/D-13: a teammate's face-up card renders the owner-approved
 * firework burst face (burst count is the only rank signal — no corner
 * numeral, per 06.1-07's owner override) via `FireworkCardFace`, and the
 * burst art's hue stays fully solid regardless of clue state (D-10). UAT
 * gap 35 (sixth owner review, 2026-09-18): the Phase 6 luminosity frame
 * that used to sit on the tile's border/box-shadow is deleted entirely —
 * a card's border/box-shadow is now a fixed constant, and the only
 * clue-driven visual is `TeammateHintIndicator`'s hint overlay (same facts
 * the card's own holder would see about it, D-09). The automatic
 * clue-mark pip band is gone (HINT-04) — hints render on the tile itself,
 * and the tile gets its own raised, opaque surface (TILE-01) distinct
 * from the board beneath it. UAT gap 7 (06.2-17): the tile-colour
 * preference is a translucent overlay painted above the card art, not the
 * tile's own background — the tile container's background stays a
 * constant `var(--color-surface)`.
 */
export function TeammateCard({
  card,
  seatId,
  game,
  ctx,
  justClued,
  open,
  onToggle,
  onGiveClue,
  hintsVisible,
  accumulateHints = false,
  tileColor = DEFAULT_TILE_COLOR,
}: TeammateCardProps) {
  const hints = hintDisplayFor(card.facts, { accumulate: accumulateHints });
  const hasHints = hintsVisible && (hints.colorHints.length > 0 || hints.numberHints.length > 0);

  // TILE-01/D-12/UAT gap 35: a tile is a raised, opaque object distinct
  // from the board beneath it — a downward drop-shadow. The Phase 6
  // luminosity frame this shadow used to compose with is deleted entirely;
  // border/box-shadow are now fixed, non-clue-driven constants.
  const tileBorder = `${TILE_BORDER_PX}px solid var(--color-border)`;
  const tileShadow = "0 2px 4px var(--color-tile-shadow)";

  // UAT gap 16 / D-05..D-08 (Phase 7, owner-confirmed 2026-09-18): a visible
  // (non-hidden) card's own rank IS always a legal quick-clue option — no
  // new legality rule invented here. Rank always touches its own card
  // (RULES-11's `disabledReasonFor` is called with the real derived clue,
  // never a placeholder), so `rankDisabled` reduces exactly to the shared
  // ended/reconnecting/not-your-turn/no-tokens gate.
  //
  // The colour slot is different: which colour buttons (if any) a tile
  // offers is derived from a single, variant-agnostic source of truth —
  // `colorClueOptionsFor(game, card.suit)` — the nameable colours that
  // actually touch a tile of this suit, per the engine's own
  // `colorClueTouches` predicate. Zero options (Black, owner gap closure
  // 2026-09-18: "you cannot hint at the color black") means no colour
  // control at all, not even a disabled one. One option equal to the tile's
  // own suit is the normal case: a single button. More than one option
  // (Rainbow: every nameable colour touches it) is a compact ROW
  // (`colorRow` below) — every entry always touches the clicked rainbow
  // tile by the engine's own rule, so the row shares rank's own gate
  // (D-07): no per-entry legality check, never any disabled-reason text
  // (UAT gap 15's sibling rule). This is never a hardcoded suit-name
  // comparison against rainbow or black specifically, so a future variant
  // would be handled correctly without editing this file.
  const rankDisabled =
    card.hidden ||
    disabledReasonFor(game, { kind: "clue", targetSeatId: seatId, clue: { type: "rank", value: card.rank } }, ctx) !==
      null;
  const colorOptions = card.hidden ? [] : colorClueOptionsFor(game, card.suit);
  const colorOffered = colorOptions.length > 0;
  const colorRow = colorOptions.length > 1 ? colorOptions : null;
  const colorDisabled =
    card.hidden ||
    (colorRow !== null
      ? rankDisabled
      : !colorOffered ||
        disabledReasonFor(game, { kind: "clue", targetSeatId: seatId, clue: { type: "color", value: card.suit } }, ctx) !==
          null);
  // Prefer not opening the popover at all when nothing in it could ever be
  // clicked (RULES-11 constraint from the gap-closure task) — rank is the
  // more permissive of the two, so "openable" tracks it.
  const openable = !rankDisabled;

  // Panel round 1 (clue touch preview): while one of this hand's popover
  // choices is hovered/focused, every card that clue would touch — this
  // one or a sibling — shows a dashed outline in the clue's colour. Drawn
  // as an `outline` on the outer wrapper, outside the tile's own z-stack.
  const previewApi = useContext(CluePreviewContext);
  const preview = previewApi?.preview ?? null;
  const previewColor = preview !== null && preview.cardIds.has(card.id) ? preview.color : null;
  const previewed = previewColor !== null;

  function handlePreview(clue: Clue | null) {
    if (!previewApi) return;
    if (clue === null) {
      previewApi.setPreview(null);
      return;
    }
    previewApi.setPreview({
      cardIds: new Set(clueTouchIdsForTarget(game, seatId, clue)),
      color: clue.type === "color" ? SUIT_VISUALS[clue.value].hueVar : "var(--color-clue-number)",
    });
  }

  function handleTileClick() {
    if (card.hidden) return;
    if (!open && !openable) return;
    onToggle();
  }

  return (
    <span
      data-clue-tile={card.id}
      data-clue-preview={previewed ? "true" : undefined}
      className="relative inline-block rounded-md"
      style={previewColor !== null ? { outline: `2px dashed ${previewColor}`, outlineOffset: 2 } : undefined}
    >
      <button
        type="button"
        data-testid={`other-hand-card-${card.id}`}
        data-just-clued={String(justClued)}
        data-hints={String(hasHints)}
        aria-haspopup={card.hidden ? undefined : "menu"}
        aria-expanded={card.hidden ? undefined : open}
        onClick={handleTileClick}
        className="relative inline-flex flex-col items-center justify-center rounded-md border-0 p-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        style={{
          width: CARD_WIDTH,
          height: CARD_HEIGHT,
          backgroundColor: "var(--color-surface)",
          border: tileBorder,
          boxShadow: tileShadow,
          // Panel round 1: a tile whose popover cannot open (not your turn,
          // no clue tokens) no longer advertises a click it ignores — the
          // affordance speaks for itself (UAT gap 15: no reason text).
          cursor: card.hidden || (!open && !openable) ? "default" : "pointer",
          // The tile is its own stacking context (lib/hanabi-layers.ts), so
          // the art/tint/hint/pulse z-indexes below only order the tile's
          // own layers and never paint over the board's overlays.
          isolation: "isolate",
        }}
      >
        {!card.hidden ? (
          // UAT gap 29 (fifth owner review): this wrapper must be `inline-flex`,
          // not the default `block`. FireworkCardFace/FireworkCardBack render
          // as `inline-block` — inside a `block` parent that participates in
          // normal text-line layout, an inline-block child sits on the text
          // baseline and leaves a small "descender" gap beneath it (classic
          // inline-block whitespace-gap quirk), inflating this wrapper's own
          // measured height a few px beyond the card's real 78px. Since this
          // wrapper is the tile button's one flex item (button is
          // `inline-flex items-center justify-center`), that inflated height
          // shifted the visible card upward within the centered flex item,
          // leaving a sliver of the button's own background exposed below the
          // card — the "stray line" at the bottom of every face-up tile.
          // `inline-flex` (matching every other FireworkCardFace/Back call
          // site in Table.tsx/DiscardOverlay.tsx, which never had this bug)
          // makes the card the flex item directly, with no baseline gap.
          <span data-testid="card-identity" className="relative inline-flex" style={{ zIndex: CARD_LAYER.art }}>
            <FireworkCardFace suit={card.suit} rank={card.rank} width={CARD_WIDTH} height={CARD_HEIGHT} exposeSuit />
            {/* WR-03: the rank is part of the accessible name ("Red 3") —
                FireworkCardFace's exposeSuit-gated title/aria-label already
                covers this; this sr-only span is redundant-but-explicit
                accessible text preserved from the prior identity markup. */}
            <span className="sr-only">{`${SUIT_VISUALS[card.suit].label} ${card.rank}`}</span>
          </span>
        ) : (
          // An unseated viewer (spectator-shaped RoomView, no seat of their
          // own) gets the neutral card back here in place of the burst face.
          // Same `inline-flex` fix as the face-up branch above (UAT gap 29).
          <span className="relative inline-flex" style={{ zIndex: CARD_LAYER.art }}>
            <FireworkCardBack width={CARD_WIDTH} height={CARD_HEIGHT} />
          </span>
        )}

        {/* UAT gap 7 (06.2-17): the card-art/identity span above is
            `position: relative; z-index: 10` (not absolutely positioned, so
            its stacking level does not follow DOM order) — this overlay
            must carry a higher explicit z-index to actually paint above
            that opaque art and darken it, rather than being hidden beneath
            it despite coming later in the markup.
            The testid deliberately does NOT start with "other-hand-card-"
            — several existing selectors/helpers (e2e's teammateHandCardIds,
            production FlyToLayer.tsx's fly-to-source-rect lookup) prefix-
            match that exact string to find the card's own tile element; a
            testid starting with it would silently double-match and corrupt
            both.
            The hint overlay and the clue pulse below carry higher z-indexes
            still (CARD_LAYER in lib/hanabi-layers.ts), so a teammate's clue
            ring is drawn ON the card rather than hidden under its art. */}
        <span
          aria-hidden="true"
          data-testid={`tile-color-overlay-other-hand-card-${card.id}`}
          className="pointer-events-none absolute inset-0 rounded-md"
          style={{ backgroundColor: tileColor, zIndex: CARD_LAYER.tint }}
        />

        <TeammateHintIndicator
          facts={card.facts}
          visible={hintsVisible}
          width={CARD_WIDTH}
          height={CARD_HEIGHT}
          accumulate={accumulateHints}
          testId={`other-hand-card-${card.id}-hints`}
          // Panel round 2 (visual #1): on a face-up tile the glyph chips
          // keep clear of the rank bursts (the face's only rank signal).
          // This overlay's origin is inside the tile's 1px border while the
          // face starts at the border's outer edge, so the face's discs and
          // visible box are shifted into the overlay's coordinates.
          keepClear={
            card.hidden
              ? undefined
              : {
                  discs: burstKeepClearFor(card.rank, CARD_WIDTH, CARD_HEIGHT, -TILE_BORDER_PX),
                  width: CARD_WIDTH - 2 * TILE_BORDER_PX,
                  height: CARD_HEIGHT - 2 * TILE_BORDER_PX,
                }
          }
        />

        {justClued && (
          <span
            aria-hidden="true"
            data-testid={`clue-pulse-other-hand-card-${card.id}`}
            className="anim-clue-touch pointer-events-none absolute inset-0 rounded-md"
            style={{ "--clue-pulse-color": cluePulseColorFor(card.facts), zIndex: CARD_LAYER.pulse } as CSSProperties}
          />
        )}
      </button>

      {open && !card.hidden && (
        <CluePopover
          suit={card.suit}
          rank={card.rank}
          colorDisabled={colorDisabled}
          rankDisabled={rankDisabled}
          colorRow={colorRow}
          colorOffered={colorOffered}
          onGiveColor={(value) => onGiveClue({ type: "color", value })}
          onGiveRank={() => onGiveClue({ type: "rank", value: card.rank })}
          touchCountFor={(clue) => clueTouchCountForTarget(game, seatId, clue)}
          targetLabel={ctx.labelFor?.(seatId)}
          onPreview={handlePreview}
        />
      )}
    </span>
  );
}
