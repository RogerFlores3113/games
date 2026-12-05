import type { PointerEvent as ReactPointerEvent } from "react";
import type { Clue, HanabiCardView, HanabiView, Variant } from "@games/rules";
import { shiftOffsetsForDrag } from "../../lib/hanabi-drag-logic";
import type { ActionContext } from "../../lib/hanabi-visual-logic";
import { NOTE_ROW_PX } from "../../lib/layout-budget";
import { BOARD_LAYER } from "../../lib/hanabi-layers";
import { SENDING_LABEL } from "../../lib/hanabi-pending-action";
import { NoteBox } from "./NoteBox";
import { CARD_WIDTH, OwnHandCard } from "./OwnHandCard";
import { TeammateCard } from "./TeammateCard";

export interface SeatStatusProps {
  seatId: string;
  connected: boolean;
}

/** D-03: the Phase 4/5 seat-status contract, restyled compactly for the
 * in-game hand header — testid, data-connected flag, and copy are all
 * preserved verbatim (Playwright asserts against them directly). */
export function SeatStatus({ seatId, connected }: SeatStatusProps) {
  return (
    <div
      data-testid={"seat-status-" + seatId}
      data-connected={String(connected)}
      className="flex items-center gap-[length:var(--space-xs)]"
    >
      <span
        aria-hidden="true"
        className="inline-block h-2 w-2 rounded-full"
        style={{
          backgroundColor: connected ? "var(--color-status-connected)" : "var(--color-status-disconnected)",
        }}
      />
      <span
        className="text-[length:var(--text-label)]"
        style={{ color: "var(--color-text-muted)", lineHeight: "var(--text-label--line-height)" }}
      >
        {connected ? "Connected" : "Disconnected"}
      </span>
    </div>
  );
}

export interface TeammateHandProps {
  hand: { seatId: string; cards: HanabiCardView[] };
  label: string;
  connected: boolean;
  variant: Variant;
  isActive: boolean;
  justCluedIds: ReadonlySet<string>;
  /** UAT gap 16: the redacted view and shared action-legality context —
   * threaded down to each `TeammateCard` so its quick-clue popover can
   * derive its own two buttons' disabled state from the same
   * `disabledReasonFor` source every other control uses, rather than a
   * new invented rule. */
  game: HanabiView;
  ctx: ActionContext;
  /** UAT gap 16: the id of the ONE card whose quick-clue popover is
   * currently open (across the whole board, not just this hand), or null.
   * Owned by `HanabiBoard` so at most one popover is ever open at once. */
  openCardId: string | null;
  onToggleCard: (cardId: string) => void;
  onGiveClue: (targetSeatId: string, clue: Clue) => void;
  /** HINT-03/D-05: the set of card ids whose hint overlay currently
   * renders, derived per-render by `hintsVisibleForCard` (turn-history
   * based, never a timer). `undefined` means "not yet wired" and every
   * card renders its hint, matching the pre-06.2-06 default. */
  hintsVisible?: ReadonlySet<string>;
  /** Keep-hints-visible preference (D-05/HINT-03), threaded to each card's
   * hint overlay where it switches the display from "the latest clue only"
   * to "every clue this card has received" — see HintIndicator's header for
   * why the toggle owns that distinction. */
  accumulateHints?: boolean;
  /** TILE-03/D-13: the viewer's personal tile-colour preference, applied to
   * every teammate tile too (D-13 — affects only that player's own view). */
  tileColor?: string;
}

/** D-02/D-19, UAT gap 16: one teammate's hand — the active-player ring,
 * restyled seat status, and a row of tiles each carrying its OWN quick-clue
 * popover (via `TeammateCard`). Preserves `other-hand-{seatId}` /
 * `other-hand-card-{id}` testids (D-24) — no other testid in this component
 * may start with "other-hand-". The `variant` prop is unused now that the
 * deleted automatic clue-mark pip band (HINT-04) no longer reads a card's
 * candidate suits per variant, but stays on the props type — HanabiBoard.tsx
 * still threads it through, and TeammateCard's own hint derivation is
 * variant-independent (facts alone). The deleted `CluePicker`'s
 * separate "select a teammate as the clue target" step (the former `Clue`
 * button and the whole row's click-to-target affordance) is gone — a
 * teammate is now only ever a clue target by way of clicking one of their
 * own tiles, which implies both the target (this hand's seat) and the clue
 * itself (that tile's own suit/rank) at once. */
export function TeammateHand({
  hand,
  label,
  connected,
  isActive,
  justCluedIds,
  game,
  ctx,
  openCardId,
  onToggleCard,
  onGiveClue,
  hintsVisible,
  accumulateHints = false,
  tileColor,
}: TeammateHandProps) {
  // 06.2-21, owner review: "hands are just username + hand itself on a
  // small board (same tiling background as play board)" — the outer
  // wrapper is now the same `.board-surface` tiled panel Table.tsx uses,
  // with minimal padding rather than a bordered/padded card. The active-
  // turn ring is now a thin box-shadow ring (adds no layout height) instead
  // of a 2px border, so it doesn't grow the fixed teammate-band footprint.
  return (
    <div
      data-testid={"other-hand-" + hand.seatId}
      data-active={String(isActive)}
      className="board-surface flex flex-col items-center gap-[2px] rounded-md p-[2px]"
      style={{
        boxShadow: isActive ? "0 0 0 2px var(--color-turn), 0 0 12px 0 rgba(155, 101, 247, 0.4)" : "none",
      }}
    >
      <div className="flex items-center gap-[length:var(--space-xs)]">
        <span
          className="text-[length:var(--text-label)] font-semibold"
          style={{ color: "var(--color-text-muted)", lineHeight: "var(--text-label--line-height)" }}
        >
          {label}
        </span>
        <SeatStatus seatId={hand.seatId} connected={connected} />
      </div>

      <div role="group" aria-label={`${label}'s cards`} className="flex gap-[length:var(--space-xs)] rounded-md">
        {hand.cards.map((card) => (
          <TeammateCard
            key={card.id}
            card={card}
            seatId={hand.seatId}
            game={game}
            ctx={ctx}
            justClued={justCluedIds.has(card.id)}
            open={openCardId === card.id}
            onToggle={() => onToggleCard(card.id)}
            onGiveClue={(clue) => onGiveClue(hand.seatId, clue)}
            hintsVisible={hintsVisible ? hintsVisible.has(card.id) : true}
            accumulateHints={accumulateHints}
            tileColor={tileColor}
          />
        ))}
      </div>
    </div>
  );
}

export interface OwnHandProps {
  cards: HanabiCardView[];
  variant: Variant;
  roomCode: string;
  youSeatId: string | null;
  connected: boolean;
  isYourTurn: boolean;
  turnText: string;
  /** Panel r2: the viewer's own move is in flight. The turn indicator keeps
   * its text (it still answers "whose turn is it?", and tests read it) and
   * shows the in-flight state through `data-sending`, a dimmed pill and a
   * small separate "Sending…" label beside it. */
  sending?: boolean;
  justCluedIds: ReadonlySet<string>;
  disabled: boolean;
  /** HAND-02 (owner request, 2026-09-19): the P/D keyboard fallback for a
   * focused tile — bound per-card (with that card's id) below, and routed by
   * the caller through the same legality gate a drag drop uses. */
  onKeyAction: (cardId: string, action: "play" | "discard") => void;
  /** D-15/D-16/D-20: drag state and callbacks from `useHandDrag`, threaded
   * through unchanged — `OwnHand` never re-derives drag geometry itself. */
  draggingCardId: string | null;
  dragOffset: { x: number; y: number } | null;
  /** DRAG-01/D-08: the current reorder drop index and the measured slot
   * pitch, threaded straight from `useHandDrag`'s `dragState` — `OwnHand`
   * feeds both into `shiftOffsetsForDrag` to compute the drop-gap preview.
   * `null`/`undefined` (no drag, or hovering a non-reorder zone) yields an
   * all-zero shift via that same pure function. */
  dropIndex?: number | null;
  slotPitchPx?: number | null;
  onCardPointerDown: (cardId: string, event: ReactPointerEvent) => void;
  registerSlot: (cardId: string, el: HTMLElement | null) => void;
  /** HINT-03/D-05: the set of card ids whose hint overlay currently
   * renders, derived per-render by `hintsVisibleForCard` (turn-history
   * based, never a timer). `undefined` means "not yet wired" and every
   * card renders its hint, matching the pre-06.2-06 default. */
  hintsVisible?: ReadonlySet<string>;
  /** Keep-hints-visible preference (D-05/HINT-03), threaded to each card's
   * hint overlay where it switches the display from "the latest clue only"
   * to "every clue this card has received" — see HintIndicator's header for
   * why the toggle owns that distinction. */
  accumulateHints?: boolean;
  /** TILE-03/D-13: the viewer's personal tile-colour preference. */
  tileColor?: string;
  /** Panel r1 (motion #1): the card whose play/discard is in flight, held
   * at its drop point (`sendingOffset`, pre-zoom px; null holds it in its
   * slot), and the card just handed back after a refused or lost move. */
  sendingCardId?: string | null;
  sendingOffset?: { x: number; y: number } | null;
  returningCardId?: string | null;
  /** Panel r1 (realtime #1): a one-line note about the viewer's last move
   * (refused, unanswered, lost to a dropped connection). Floats just above
   * the band, so it takes no layout height (UI-11's 1280x720 budget). */
  notice?: { id: number; text: string } | null;
}

/** D-02/D-15/D-19: the viewer's own hand. Every `OwnHandCard` receives only
 * `card.facts` — never the card itself — structurally preserving the D-15
 * identity boundary at this call site too. Each slot keeps a fixed
 * `NOTE_ROW_PX`-tall note row above the card holding the existing
 * `NoteBox` (HINT-04 removes the marks-zone band that used to sit there
 * instead; 06.2-06 replaced the click-to-reveal chip with this
 * always-visible, autosaving box). */
export function OwnHand({
  cards,
  variant,
  roomCode,
  youSeatId,
  connected,
  isYourTurn,
  turnText,
  sending = false,
  justCluedIds,
  disabled,
  onKeyAction,
  draggingCardId,
  dragOffset,
  dropIndex,
  slotPitchPx,
  onCardPointerDown,
  registerSlot,
  hintsVisible,
  accumulateHints = false,
  tileColor,
  sendingCardId = null,
  sendingOffset = null,
  returningCardId = null,
  notice = null,
}: OwnHandProps) {
  // DRAG-01/D-08: the drop-gap preview — a pure function of the current
  // hand order and drag state (see shiftOffsetsForDrag's own header), never
  // cached or timer-driven. When no drag is in flight, draggingCardId is
  // null and every offset resolves to 0 regardless of the other inputs.
  const handIds = cards.map((card) => card.id);
  const currentDragIndex = draggingCardId !== null ? handIds.indexOf(draggingCardId) : -1;
  const effectiveTargetIndex = dropIndex ?? (currentDragIndex === -1 ? 0 : currentDragIndex);
  const shiftOffsets = shiftOffsetsForDrag(
    handIds,
    draggingCardId,
    effectiveTargetIndex,
    slotPitchPx ?? CARD_WIDTH,
  );

  // 06.2-21, owner review: same board-surface/minimal-padding treatment as
  // TeammateHand — the active-turn ring is a box-shadow ring (no layout
  // height) instead of a 2px border.
  return (
    <section
      data-testid="own-band"
      data-active={String(isYourTurn)}
      className="board-surface relative flex flex-col items-center gap-[2px] rounded-md p-[2px]"
      style={{
        boxShadow: isYourTurn ? "0 0 0 2px var(--color-turn), 0 0 12px 0 rgba(155, 101, 247, 0.4)" : "none",
      }}
    >
      {notice !== null && (
        <p
          key={notice.id}
          role="status"
          data-testid="action-notice"
          className="action-notice pointer-events-none absolute whitespace-nowrap rounded px-[length:var(--space-sm)] text-[length:var(--text-label)] font-semibold"
          style={{
            zIndex: BOARD_LAYER.notice,
            bottom: "calc(100% + 4px)",
            left: "50%",
            transform: "translateX(-50%)",
            color: "var(--color-text)",
            backgroundColor: "var(--color-surface)",
            border: "1px solid var(--color-destructive)",
            lineHeight: "var(--text-label--line-height)",
          }}
        >
          {notice.text}
        </p>
      )}
      <div className="flex flex-row items-center gap-[length:var(--space-sm)]">
        <p
          data-testid="turn-indicator"
          data-your-turn={String(isYourTurn)}
          data-sending={String(sending)}
          className={
            isYourTurn
              ? "rounded px-[length:var(--space-sm)] text-[length:var(--text-label)] font-semibold"
              : "text-[length:var(--text-body)]"
          }
          style={
            isYourTurn
              ? {
                  backgroundColor: "var(--color-turn)",
                  color: "var(--color-bg)",
                  lineHeight: "var(--text-label--line-height)",
                  opacity: sending ? 0.55 : 1,
                  transition: "opacity 150ms ease-out",
                }
              : { color: "var(--color-text-muted)", lineHeight: "var(--text-body--line-height)" }
          }
        >
          {turnText}
        </p>
        {sending && (
          <span
            data-testid="sending-label"
            className="text-[length:var(--text-label)] font-semibold"
            style={{ color: "var(--color-text-muted)", lineHeight: "var(--text-label--line-height)" }}
          >
            {SENDING_LABEL}
          </span>
        )}
        <span
          className="text-[length:var(--text-label)] font-semibold"
          style={{ color: "var(--color-text-muted)", lineHeight: "var(--text-label--line-height)" }}
        >
          Your hand
        </span>
        {youSeatId !== null && <SeatStatus seatId={youSeatId} connected={connected} />}
      </div>

      <div data-testid="own-hand" className="flex gap-[length:var(--space-md)]">
        {cards.map((card, i) => (
          <div
            key={card.id}
            data-card-id={card.id}
            ref={(el) => registerSlot(card.id, el)}
            className="flex flex-col items-center"
            style={{ width: CARD_WIDTH }}
          >
            {/* fix(06.2): explicit width matching the card below — an
                unconstrained `w-full` note input previously inherited the
                browser's ~200px default text-input width instead of
                CARD_WIDTH, silently doubling every own-hand slot's footprint
                and starving the controls row of the space it needed to sit
                beside the hand rather than wrap under it (UI-11). */}
            <div
              className="flex items-center justify-end"
              style={{ height: NOTE_ROW_PX, width: CARD_WIDTH }}
            >
              {youSeatId !== null && (
                <NoteBox key={card.id} roomCode={roomCode} seatId={youSeatId} cardId={card.id} slotNumber={i + 1} />
              )}
            </div>
            <OwnHandCard
              facts={card.facts}
              slotNumber={i + 1}
              justClued={justCluedIds.has(card.id)}
              disabled={disabled}
              dragging={draggingCardId === card.id}
              dragOffset={draggingCardId === card.id ? dragOffset : null}
              onPointerDown={(event) => onCardPointerDown(card.id, event)}
              onKeyAction={(action) => onKeyAction(card.id, action)}
              hintsVisible={hintsVisible ? hintsVisible.has(card.id) : true}
              accumulateHints={accumulateHints}
              tileColor={tileColor}
              shiftOffsetPx={shiftOffsets[card.id] ?? 0}
              sending={sendingCardId === card.id}
              sendingOffset={sendingCardId === card.id ? sendingOffset : null}
              returning={returningCardId === card.id}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
