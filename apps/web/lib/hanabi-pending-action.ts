import type { HanabiView } from "@games/rules";
import type { Point } from "./hanabi-drag-logic";

/**
 * Pure bookkeeping for the viewer's own in-flight play/discard/clue (panel
 * r1, motion #1 / realtime #1). The server stays authoritative: nothing here
 * decides whether a move happened. It only reads the next server view's
 * public history to tell "my move landed" from "still waiting", and maps a
 * server refusal code to a short line of copy. Nothing is queued or resent
 * (D-06): a lost move is only made visible, never retried.
 *
 * Own-hand identity is never touched: a pending play/discard is tracked by
 * card id alone.
 */

export type PendingActionKind = "play" | "discard" | "clue";

export interface PendingAction {
  kind: PendingActionKind;
  /** The own-hand card being played/discarded; null for a clue. */
  cardId: string | null;
  /** The clued seat; null for a play/discard. */
  targetSeatId: string | null;
  /** `game.history.length` when the move was sent: any confirming entry
   * must sit at or after this index. */
  baseHistoryLength: number;
  /** Where a dragged card was released (pre-zoom px, the same space as the
   * drag offset), so it can stay there while the move is in flight. Null
   * for a P/D key press or a clue. */
  dropOffset: Point | null;
}

/** The subset of a board action request this module needs — structurally
 * compatible with HanabiBoard's `HanabiActionRequest`. */
export type PendingActionRequest =
  | { type: "play"; cardId: string }
  | { type: "discard"; cardId: string }
  | { type: "clue"; targetSeatId: string }
  | { type: "reorder" }
  | { type: "reorderDiscard" };

/** With no confirming frame after this long while seated, the move is
 * treated as lost and the card goes back to the hand. */
export const PENDING_ACTION_TIMEOUT_MS = 8000;

/** The drop-zone reason and turn-indicator text while a move is in flight
 * (one move at a time: a second play/discard/clue waits for the answer). */
export const SENDING_LABEL = "Sending…";

/** D-20: a dragged own-hand card is lifted to this scale. */
export const CARD_DRAG_SCALE = 1.05;

/** A card held at its drop point while its move is in flight settles to
 * this scale (slightly below rest, reading as "set down, waiting"). */
export const CARD_SENDING_SCALE = 0.96;

/** How long a returned card shakes (matches `.anim-card-reject`). */
export const CARD_REJECT_MS = 320;

/** How long a notice line stays up. */
export const ACTION_NOTICE_MS = 4000;

/** Builds the pending record for a request, or null for requests that carry
 * no in-flight state (the reorders already have their own optimistic
 * order). */
export function pendingActionFor(
  request: PendingActionRequest,
  game: Pick<HanabiView, "history">,
  dropOffset: Point | null = null,
): PendingAction | null {
  const baseHistoryLength = game.history.length;
  switch (request.type) {
    case "play":
    case "discard":
      return {
        kind: request.type,
        cardId: request.cardId,
        targetSeatId: null,
        baseHistoryLength,
        dropOffset,
      };
    case "clue":
      return { kind: "clue", cardId: null, targetSeatId: request.targetSeatId, baseHistoryLength, dropOffset: null };
    default:
      return null;
  }
}

/**
 * True once `game` shows the pending move as applied: a history entry at or
 * after the base index, made by the viewer's own seat, of the same kind (a
 * misplay is recorded as a `play` entry, so it confirms a play too). For a
 * play/discard the card id must match as well; as a fallback, a card that
 * has left the viewer's hand also counts (the server removed it).
 */
export function isPendingActionConfirmed(
  pending: PendingAction,
  game: Pick<HanabiView, "history" | "yourSeatId" | "yourHand">,
): boolean {
  const entries = game.history.slice(pending.baseHistoryLength);
  for (const entry of entries) {
    if (entry.seatId !== game.yourSeatId) continue;
    if (pending.kind === "clue") {
      if (entry.type === "clue" && entry.targetSeatId === pending.targetSeatId) return true;
      continue;
    }
    if (entry.type === pending.kind && entry.cardId === pending.cardId) return true;
  }
  if (pending.cardId !== null) {
    return !game.yourHand.some((card) => card.id === pending.cardId);
  }
  return false;
}

/** Copy for a Hanabi rules refusal, keyed by the server's closed error code
 * (`HanabiErrorCodeSchema`). An unknown or missing code gets a generic line. */
const HANABI_ERROR_TEXT: Readonly<Record<string, string>> = {
  not_your_turn: "It's not your turn.",
  invalid_action: "That move isn't allowed.",
  game_over: "The game is over.",
  card_not_in_hand: "That card already left your hand.",
  no_clue_tokens: "No clue tokens left.",
  clue_touches_nothing: "That clue touches no cards.",
  clue_target_invalid: "You can't clue that player.",
  discard_at_max_clues: "You can't discard with 8 clue tokens.",
  clue_color_not_nameable: "That colour can't be named here.",
};

const KIND_NOUN: Readonly<Record<PendingActionKind, string>> = {
  play: "play",
  discard: "discard",
  clue: "clue",
};

/** The notice shown when the server refuses the viewer's move. */
export function actionRejectedText(kind: PendingActionKind | null, gameErrorCode: string | null): string {
  const reason = gameErrorCode !== null ? HANABI_ERROR_TEXT[gameErrorCode] : undefined;
  const noun = kind !== null ? KIND_NOUN[kind] : "move";
  return reason !== undefined ? `Not accepted: ${reason}` : `The table didn't accept your ${noun}.`;
}

/** The notice shown when no confirming frame arrived in time. */
export function actionTimedOutText(kind: PendingActionKind): string {
  return `No reply to your ${KIND_NOUN[kind]}. Try again.`;
}

/** The notice shown the moment the connection drops with a move in flight. */
export function actionConnectionLostText(kind: PendingActionKind): string {
  return `Connection dropped. Checking your ${KIND_NOUN[kind]}…`;
}

/** The notice shown once the room is back, for a move that was in flight
 * when the connection dropped. */
export function actionAfterReconnectText(kind: PendingActionKind, confirmed: boolean): string {
  return confirmed
    ? `Reconnected. Your ${KIND_NOUN[kind]} went through.`
    : `Reconnected. Your ${KIND_NOUN[kind]} didn't reach the table.`;
}
