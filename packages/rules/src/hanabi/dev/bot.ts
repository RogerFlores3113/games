// The dev-mode Hanabi bot. It peeks at its own hand (dev mode sees the
// whole state), so it is a quick way to move a test game along, not a model
// of good play. Every move it returns is one `applyHanabiAction` accepts:
// it only picks among candidates the engine's own legality predicates pass.

import { activeSeatId, canClue, canDiscard, canPlay } from "../legality";
import { checkHanabiGameEnd } from "../endgame";
import { RANKS, variantConfig, type VariantConfig } from "../variant";
import type { Clue, HanabiAction, HanabiState, HandSlot } from "../state";
import { isCritical, isPlayable, isTrash } from "./cards";

/** `play`: plays what scores, clues what the next seats can play, discards
 * the least useful card. `drain`: never plays, and discards whenever it may,
 * so the deck runs down without the stacks moving (the final-round jump). */
export type BotPolicy = "play" | "drain";

function discardChoice(state: HanabiState, config: VariantConfig, seatId: string, slots: readonly HandSlot[]): HanabiAction | null {
  const legal = slots.filter((slot) => canDiscard(state, seatId, slot.card.id).legal);
  const pick =
    legal.find((slot) => isTrash(state, config, slot.card)) ??
    legal.find((slot) => !isCritical(state, config, slot.card)) ??
    legal[0];
  return pick === undefined ? null : { type: "discard", cardId: pick.card.id };
}

function clueChoice(state: HanabiState, config: VariantConfig, seatId: string): HanabiAction | null {
  const seatCount = state.seatIds.length;
  const start = state.seatIds.indexOf(seatId);
  const targets = Array.from({ length: seatCount - 1 }, (_, i) => state.seatIds[(start + 1 + i) % seatCount]!);
  const legal = (targetSeatId: string, clue: Clue): HanabiAction | null =>
    canClue(state, seatId, targetSeatId, clue).legal ? { type: "clue", targetSeatId, clue } : null;

  // A rank clue on a playable card its holder has not been told the rank of.
  for (const targetSeatId of targets) {
    const hand = state.hands.find((h) => h.seatId === targetSeatId);
    for (const slot of hand?.slots ?? []) {
      if (!isPlayable(state, config, slot.card)) continue;
      if (slot.facts.positiveClues.some((clue) => clue.type === "rank")) continue;
      const move = legal(targetSeatId, { type: "rank", value: slot.card.rank });
      if (move !== null) return move;
    }
  }
  // Otherwise any clue at all, so a clue token gets spent and the table moves.
  for (const targetSeatId of targets) {
    for (const color of config.cluableColors) {
      const move = legal(targetSeatId, { type: "color", value: color });
      if (move !== null) return move;
    }
    for (const rank of RANKS) {
      const move = legal(targetSeatId, { type: "rank", value: rank });
      if (move !== null) return move;
    }
  }
  return null;
}

/** The active seat's next move, or `null` once the game is over. */
export function chooseBotAction(state: HanabiState, policy: BotPolicy = "play"): HanabiAction | null {
  if (checkHanabiGameEnd(state) !== null) return null;
  const config = variantConfig(state.variant);
  const seatId = activeSeatId(state);
  const slots = state.hands.find((h) => h.seatId === seatId)?.slots ?? [];

  if (policy === "play") {
    const playable = slots.find((slot) => isPlayable(state, config, slot.card) && canPlay(state, seatId, slot.card.id).legal);
    if (playable !== undefined) return { type: "play", cardId: playable.card.id };
  } else {
    const discard = discardChoice(state, config, seatId, slots);
    if (discard !== null) return discard;
  }
  const clue = clueChoice(state, config, seatId);
  if (clue !== null) return clue;
  const discard = discardChoice(state, config, seatId, slots);
  if (discard !== null) return discard;
  // Nothing else is legal: a play always is (a misplay costs a fuse).
  const first = slots[0];
  return first === undefined ? null : { type: "play", cardId: first.card.id };
}
