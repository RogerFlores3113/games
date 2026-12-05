// A fresh Hanabi game for `seatIds`, `variant` and `seed`. The adapter's
// `createInitialState` and the dev-mode redeal both build games here, so a
// redealt dev game is exactly what a real start would have dealt.

import type { Variant } from "../adapter";
import { dealInitialHands } from "./deck";
import { MAX_CLUE_TOKENS } from "./legality";
import { variantConfig } from "./variant";
import type { HanabiState, StackEntry } from "./state";

export function createHanabiState(input: { seatIds: readonly string[]; variant: Variant; seed: string }): HanabiState {
  const { seatIds, variant, seed } = input;
  const config = variantConfig(variant);
  const { hands, deck } = dealInitialHands({ config, seatIds, seed });
  const stacks: StackEntry[] = config.suits.map((suit) => ({ suit, playedRanks: [] }));

  return {
    variant,
    seatIds: [...seatIds],
    turnIndex: 0,
    hands,
    deck,
    stacks,
    discard: [],
    discardOrder: [],
    clueTokens: MAX_CLUE_TOKENS,
    fuses: 0,
    finalTurnsRemaining: null,
    history: [],
  };
}
