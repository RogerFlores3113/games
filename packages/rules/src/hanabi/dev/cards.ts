// Small whole-state readings shared by the Hanabi dev tools. Dev mode only:
// everything here sees every hand.

import { playOrderFor, nextPlayableRank, type Suit, type VariantConfig } from "../variant";
import type { HanabiCard, HanabiState } from "../state";

const SUIT_LETTER: Readonly<Record<Suit, string>> = {
  red: "R",
  yellow: "Y",
  green: "G",
  blue: "B",
  white: "W",
  rainbow: "M",
  black: "K",
};

/** "R3", "M5", "K1": suit letter (M for rainbow/multi, K for black) and rank. */
export function cardLabel(card: Pick<HanabiCard, "suit" | "rank">): string {
  return `${SUIT_LETTER[card.suit]}${card.rank}`;
}

export function suitLegend(config: VariantConfig): string {
  return config.suits.map((suit) => `${SUIT_LETTER[suit]} ${suit}`).join(", ");
}

function stackOf(state: HanabiState, suit: Suit) {
  return state.stacks.find((stack) => stack.suit === suit);
}

export function isPlayable(state: HanabiState, config: VariantConfig, card: HanabiCard): boolean {
  const stack = stackOf(state, card.suit);
  return stack !== undefined && nextPlayableRank(config, stack) === card.rank;
}

/** Already played (or its stack is past it): it can never score. */
export function isTrash(state: HanabiState, config: VariantConfig, card: HanabiCard): boolean {
  const stack = stackOf(state, card.suit);
  if (stack === undefined) return true;
  return playOrderFor(config, card.suit).indexOf(card.rank) < stack.playedRanks.length;
}

/** The last copy still able to score: discarding it loses the stack. */
export function isCritical(state: HanabiState, config: VariantConfig, card: HanabiCard): boolean {
  if (isTrash(state, config, card)) return false;
  const copies = config.rankCountsFor(card.suit)[card.rank];
  const discarded = state.discard.filter((c) => c.suit === card.suit && c.rank === card.rank).length;
  return copies - discarded <= 1;
}
