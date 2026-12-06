// Whole-state invariants for a Hanabi state edited in dev mode (a loaded
// JSON state, a snapshot, a shortcut's result). The state has already passed
// the wire schema; this checks what a schema cannot: every card of the
// variant's deck accounted for exactly once, stacks in play order, counters
// in range, hands the right size. `[]` means the state is playable.

import { buildDeck } from "../deck";
import { MAX_CLUE_TOKENS, MAX_FUSES } from "../legality";
import { handSizeFor, playOrderFor, variantConfig } from "../variant";
import type { HanabiState } from "../state";
import { cardLabel } from "./cards";

export function checkHanabiState(state: HanabiState): string[] {
  const problems: string[] = [];
  const config = variantConfig(state.variant);
  const seatCount = state.seatIds.length;

  if (seatCount < 2 || seatCount > 5) problems.push(`Hanabi takes 2 to 5 seats, not ${seatCount}.`);
  if (new Set(state.seatIds).size !== seatCount) problems.push("seatIds repeat a seat.");
  if (state.hands.length !== seatCount || state.hands.some((hand, i) => hand.seatId !== state.seatIds[i])) {
    problems.push("hands must list every seat once, in seatIds order.");
  }
  if (!Number.isInteger(state.turnIndex) || state.turnIndex < 0 || state.turnIndex >= seatCount) {
    problems.push(`turnIndex ${state.turnIndex} is not a seat (0 to ${seatCount - 1}).`);
  }
  if (state.clueTokens < 0 || state.clueTokens > MAX_CLUE_TOKENS) problems.push(`clueTokens must be 0 to ${MAX_CLUE_TOKENS}.`);
  if (state.fuses < 0 || state.fuses > MAX_FUSES) problems.push(`fuses must be 0 to ${MAX_FUSES}.`);
  if (state.finalTurnsRemaining !== null) {
    if (state.finalTurnsRemaining < 0 || state.finalTurnsRemaining > seatCount) {
      problems.push(`finalTurnsRemaining must be 0 to ${seatCount}, or null.`);
    }
    if (state.deck.length > 0) problems.push("the final round only starts once the deck is empty.");
  } else if (state.deck.length === 0) {
    problems.push("the deck is empty, so finalTurnsRemaining must be set.");
  }

  const handSize = handSizeFor(seatCount);
  for (const hand of state.hands) {
    if (hand.slots.length > handSize) problems.push(`${hand.seatId} holds ${hand.slots.length} cards; the limit is ${handSize}.`);
    else if (state.deck.length > 0 && hand.slots.length < handSize) {
      problems.push(`${hand.seatId} holds ${hand.slots.length} cards while the deck still has cards; it should hold ${handSize}.`);
    }
  }

  if (state.stacks.length !== config.suits.length || state.stacks.some((stack, i) => stack.suit !== config.suits[i])) {
    problems.push(`stacks must be ${config.suits.join(", ")}, in that order.`);
  }
  for (const stack of state.stacks) {
    const order = playOrderFor(config, stack.suit);
    if (stack.playedRanks.some((rank, i) => order[i] !== rank)) {
      problems.push(`the ${stack.suit} stack must be played in the order ${order.join(", ")}.`);
    }
  }

  const cards = [...state.hands.flatMap((hand) => hand.slots.map((slot) => slot.card)), ...state.deck, ...state.discard];
  const ids = new Set<string>();
  for (const card of cards) {
    if (ids.has(card.id)) problems.push(`card id ${card.id} is used twice.`);
    ids.add(card.id);
    if (!config.suits.includes(card.suit)) problems.push(`${card.suit} is not a suit in the ${state.variant} variant.`);
  }

  const expected = new Map<string, number>();
  for (const card of buildDeck(config)) expected.set(cardLabel(card), (expected.get(cardLabel(card)) ?? 0) + 1);
  const found = new Map<string, number>();
  const count = (label: string) => found.set(label, (found.get(label) ?? 0) + 1);
  for (const card of cards) count(cardLabel(card));
  for (const stack of state.stacks) for (const rank of stack.playedRanks) count(cardLabel({ suit: stack.suit, rank }));
  for (const label of new Set([...expected.keys(), ...found.keys()])) {
    const want = expected.get(label) ?? 0;
    const have = found.get(label) ?? 0;
    if (want !== have) problems.push(`${label}: the deck has ${want}, the state has ${have}.`);
  }

  const discardIds = state.discard.map((card) => card.id);
  if (state.discardOrder.length !== discardIds.length || [...discardIds].sort().join() !== [...state.discardOrder].sort().join()) {
    problems.push("discardOrder must list every discarded card id once.");
  }

  return problems;
}
