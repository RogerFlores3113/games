// Every Hanabi dev shortcut as one small pure function over HanabiState, in
// one registry. The ids are part of the wire contract with the web dev panel
// (and e2e/dev-mode.spec.ts). Moves that a player could make go through the
// engine's own `applyHanabiAction`, so the jumps leave a real history behind;
// the direct edits (tokens, stacks, a card in a hand) keep every card of the
// deck accounted for, which `checkHanabiState` then confirms.

import type { DevField, DevOption, DevParams, Variant } from "../../adapter";
import { mintCardId, seedToRngState } from "../../shuffle";
import { applyHanabiAction } from "../actions";
import { initialClueFacts } from "../clue-facts";
import { checkHanabiGameEnd } from "../endgame";
import { createHanabiState } from "../initial-state";
import { MAX_CLUE_TOKENS, MAX_FUSES } from "../legality";
import { RANKS, handSizeFor, playOrderFor, variantConfig, type Rank, type Suit } from "../variant";
import type { HanabiCard, HanabiState, HandSlot } from "../state";
import { chooseBotAction, type BotPolicy } from "./bot";

export type ShortcutDef = {
  readonly label: string;
  readonly group: string;
  /** The short label on the dev toolbar, for the shortcuts a playtest reaches for. */
  readonly toolbar?: string;
  fields(state: HanabiState): readonly DevField[];
  apply(state: HanabiState, params: DevParams): HanabiState;
};

const VARIANTS: readonly { value: Variant; label: string }[] = [
  { value: "base", label: "Base" },
  { value: "rainbow", label: "Rainbow" },
  { value: "black", label: "Black" },
];

/** Redeals seeded with `dev:<seed>`, so a seed always deals the same game
 * for the same variant and seat count. */
export const DEV_SEED_PREFIX = "dev:";

/** Most turns one shortcut plays: a 5-seat Black game is well under this. */
const MAX_TURNS = 300;

function readNumber(params: DevParams, name: string, min: number, max: number): number {
  const value = params[name];
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max}`);
  }
  return value;
}

function readChoice<T extends string>(params: DevParams, name: string, options: readonly { value: T }[]): T {
  const value = params[name];
  const option = options.find((o) => o.value === value);
  if (option === undefined) throw new Error(`${name} must be one of: ${options.map((o) => o.value).join(", ")}`);
  return option.value;
}

function readText(params: DevParams, name: string): string {
  const value = params[name];
  if (typeof value !== "string" && typeof value !== "number") throw new Error(`${name} is missing`);
  const text = String(value).trim();
  if (text === "") throw new Error(`${name} must not be empty`);
  return text;
}

const seatOptions = (state: HanabiState): DevOption[] => state.seatIds.map((seatId) => ({ value: seatId, label: seatId }));
const suitOptions = (state: HanabiState): DevOption[] => variantConfig(state.variant).suits.map((suit) => ({ value: suit, label: suit }));
const rankOptions: DevOption[] = RANKS.map((rank) => ({ value: String(rank), label: String(rank) }));

function requireInProgress(state: HanabiState): void {
  const ended = checkHanabiGameEnd(state);
  if (ended !== null) throw new Error(`the game is already over (${ended.reason.replaceAll("_", " ")})`);
}

/** Plays bot moves through the real engine until `done` or the game ends. */
function playBots(state: HanabiState, policy: BotPolicy, done: (state: HanabiState, turns: number) => boolean): HanabiState {
  let current = state;
  for (let turns = 0; !done(current, turns) && turns < MAX_TURNS; turns++) {
    const move = chooseBotAction(current, policy);
    if (move === null) break;
    const result = applyHanabiAction(current, current.seatIds[current.turnIndex]!, move);
    if (!result.ok) throw new Error(`the bot's ${move.type} was refused (${result.error})`);
    current = result.state;
  }
  return current;
}

/** After a direct edit: the final round runs exactly while the deck is
 * empty, and a deck with cards in it keeps every hand full. */
function settle(state: HanabiState): HanabiState {
  const config = variantConfig(state.variant);
  const handSize = handSizeFor(state.seatIds.length);
  const deck = [...state.deck];
  const hands = state.hands.map((hand) => {
    const slots = [...hand.slots];
    while (slots.length < handSize && deck.length > 0) slots.push({ card: deck.shift()!, facts: initialClueFacts(config) });
    return { ...hand, slots };
  });
  const finalTurnsRemaining = deck.length > 0 ? null : (state.finalTurnsRemaining ?? state.seatIds.length);
  return { ...state, hands, deck, finalTurnsRemaining };
}

type Pools = { hands: HandSlot[][]; deck: HanabiCard[]; discard: HanabiCard[]; discardOrder: string[] };

const poolsOf = (state: HanabiState): Pools => ({
  hands: state.hands.map((hand) => [...hand.slots]),
  deck: [...state.deck],
  discard: [...state.discard],
  discardOrder: [...state.discardOrder],
});

const withPools = (state: HanabiState, pools: Pools): HanabiState => ({
  ...state,
  hands: state.hands.map((hand, i) => ({ ...hand, slots: pools.hands[i]! })),
  deck: pools.deck,
  discard: pools.discard,
  discardOrder: pools.discardOrder,
});

const matches = (suit: Suit, rank: Rank) => (card: HanabiCard) => card.suit === suit && card.rank === rank;

/** Takes one `suit` `rank` card out of play for a stack: from the deck
 * first, then a hand, then the discard pile. */
function takeForStack(pools: Pools, suit: Suit, rank: Rank): void {
  const inDeck = pools.deck.findIndex(matches(suit, rank));
  if (inDeck >= 0) {
    pools.deck.splice(inDeck, 1);
    return;
  }
  for (const slots of pools.hands) {
    const inHand = slots.findIndex((slot) => matches(suit, rank)(slot.card));
    if (inHand >= 0) {
      slots.splice(inHand, 1);
      return;
    }
  }
  const inDiscard = pools.discard.findIndex(matches(suit, rank));
  if (inDiscard >= 0) {
    const [card] = pools.discard.splice(inDiscard, 1);
    pools.discardOrder = pools.discardOrder.filter((id) => id !== card!.id);
    return;
  }
  throw new Error(`no ${suit} ${rank} is left to play`);
}

function setStackHeight(state: HanabiState, suit: Suit, height: number): HanabiState {
  const config = variantConfig(state.variant);
  const index = state.stacks.findIndex((stack) => stack.suit === suit);
  if (index < 0) throw new Error(`${suit} is not a suit in the ${state.variant} variant`);
  const order = playOrderFor(config, suit);
  const played = state.stacks[index]!.playedRanks.length;
  const pools = poolsOf(state);
  if (height > played) {
    for (const rank of order.slice(played, height)) takeForStack(pools, suit, rank);
  } else {
    // Cards taken off a stack go back under the deck with fresh opaque ids.
    const taken = new Set([...state.deck, ...state.discard, ...state.hands.flatMap((h) => h.slots.map((s) => s.card))].map((c) => c.id));
    let rng = seedToRngState(`dev-unstack:${state.history.length}:${suit}:${height}`, "hanabi-card-ids");
    for (const rank of order.slice(height, played)) {
      const minted = mintCardId(rng, taken);
      rng = minted.rng;
      taken.add(minted.id);
      pools.deck.push({ id: minted.id, suit, rank });
    }
  }
  const stacks = state.stacks.map((stack, i) => (i === index ? { suit, playedRanks: order.slice(0, height) } : stack));
  return settle({ ...withPools(state, pools), stacks });
}

/** Puts a `suit` `rank` card into `seatId`'s slot `slotIndex` by swapping it
 * with a card of that identity elsewhere (deck, another slot, the discard
 * pile). Both moved hand cards forget their clues. */
function giveCard(state: HanabiState, seatId: string, slotIndex: number, suit: Suit, rank: Rank): HanabiState {
  const config = variantConfig(state.variant);
  const handIndex = state.seatIds.indexOf(seatId);
  const pools = poolsOf(state);
  const slots = pools.hands[handIndex];
  if (slots === undefined) throw new Error(`${seatId} is not in this game`);
  const target = slots[slotIndex];
  if (target === undefined) throw new Error(`${seatId} has no card ${slotIndex + 1}`);
  if (matches(suit, rank)(target.card)) return state;
  const fresh = (card: HanabiCard): HandSlot => ({ card, facts: initialClueFacts(config) });
  const place = (card: HanabiCard) => {
    slots[slotIndex] = fresh(card);
  };

  const inDeck = pools.deck.findIndex(matches(suit, rank));
  if (inDeck >= 0) {
    place(pools.deck[inDeck]!);
    pools.deck[inDeck] = target.card;
    return withPools(state, pools);
  }
  for (const other of pools.hands) {
    const inHand = other.findIndex((slot, i) => (other !== slots || i !== slotIndex) && matches(suit, rank)(slot.card));
    if (inHand >= 0) {
      const card = other[inHand]!.card;
      other[inHand] = fresh(target.card);
      place(card);
      return withPools(state, pools);
    }
  }
  const inDiscard = pools.discard.findIndex(matches(suit, rank));
  if (inDiscard >= 0) {
    const card = pools.discard[inDiscard]!;
    pools.discard[inDiscard] = target.card;
    pools.discardOrder = pools.discardOrder.map((id) => (id === card.id ? target.card.id : id));
    place(card);
    return withPools(state, pools);
  }
  throw new Error(`every ${suit} ${rank} is already on the stacks`);
}

export const DEV_SHORTCUTS = {
  redeal: {
    label: "Redeal from a seed",
    group: "Deal",
    toolbar: "Redeal",
    fields: (state) => [
      { name: "seed", label: "Seed", kind: "text", initial: "1" },
      {
        name: "variant",
        label: "Variant",
        kind: "choice",
        // The current variant first, so a plain Redeal keeps it.
        options: [...VARIANTS].sort((a, b) => Number(b.value === state.variant) - Number(a.value === state.variant)),
      },
    ],
    apply: (state, params) =>
      createHanabiState({
        seatIds: state.seatIds,
        variant: readChoice(params, "variant", VARIANTS),
        seed: `${DEV_SEED_PREFIX}${readText(params, "seed")}`,
      }),
  },

  "play-turns": {
    label: "Play turns with the bot (every seat)",
    group: "Jump",
    toolbar: "Play",
    fields: () => [{ name: "turns", label: "Turns", kind: "number", min: 1, max: MAX_TURNS, initial: 10 }],
    apply(state, params) {
      const turns = readNumber(params, "turns", 1, MAX_TURNS);
      requireInProgress(state);
      return playBots(state, "play", (_, played) => played >= turns);
    },
  },

  "final-round": {
    label: "Run the deck out (start the final round)",
    group: "Jump",
    toolbar: "Final round",
    fields: () => [],
    apply(state) {
      requireInProgress(state);
      if (state.finalTurnsRemaining !== null) throw new Error("the final round is already running");
      // Discards and clues only, so the stacks stay as they are.
      const result = playBots(state, "drain", (current) => current.finalTurnsRemaining !== null);
      if (result.finalTurnsRemaining === null) throw new Error("the deck did not run out");
      return result;
    },
  },

  tokens: {
    label: "Set clue tokens and fuses",
    group: "Table",
    toolbar: "Tokens",
    fields: (state) => [
      { name: "clues", label: "Clue tokens", kind: "number", min: 0, max: MAX_CLUE_TOKENS, initial: state.clueTokens },
      { name: "fuses", label: "Fuses used", kind: "number", min: 0, max: MAX_FUSES - 1, initial: Math.min(state.fuses, MAX_FUSES - 1) },
    ],
    apply(state, params) {
      requireInProgress(state);
      return { ...state, clueTokens: readNumber(params, "clues", 0, MAX_CLUE_TOKENS), fuses: readNumber(params, "fuses", 0, MAX_FUSES - 1) };
    },
  },

  turn: {
    label: "Make it a seat's turn",
    group: "Table",
    fields: (state) => [{ name: "seat", label: "Seat", kind: "choice", options: seatOptions(state) }],
    apply(state, params) {
      requireInProgress(state);
      return { ...state, turnIndex: state.seatIds.indexOf(readChoice(params, "seat", seatOptions(state))) };
    },
  },

  stack: {
    label: "Set a stack's height",
    group: "Table",
    fields: (state) => [
      { name: "suit", label: "Suit", kind: "choice", options: suitOptions(state) },
      { name: "height", label: "Cards played", kind: "number", min: 0, max: 5, initial: 4 },
    ],
    apply(state, params) {
      requireInProgress(state);
      return setStackHeight(state, readChoice(params, "suit", suitOptions(state)) as Suit, readNumber(params, "height", 0, 5));
    },
  },

  "give-card": {
    label: "Put a card in a hand",
    group: "Table",
    fields: (state) => [
      { name: "seat", label: "Seat", kind: "choice", options: seatOptions(state) },
      { name: "slot", label: "Slot (from the left)", kind: "number", min: 1, max: 5, initial: 1 },
      { name: "suit", label: "Suit", kind: "choice", options: suitOptions(state) },
      { name: "rank", label: "Rank", kind: "choice", options: rankOptions },
    ],
    apply(state, params) {
      requireInProgress(state);
      return giveCard(
        state,
        readChoice(params, "seat", seatOptions(state)),
        readNumber(params, "slot", 1, 5) - 1,
        readChoice(params, "suit", suitOptions(state)) as Suit,
        Number(readChoice(params, "rank", rankOptions)) as Rank,
      );
    },
  },

  win: {
    label: "Win now (complete every stack)",
    group: "End",
    toolbar: "Win",
    fields: () => [],
    apply(state) {
      requireInProgress(state);
      return state.stacks.reduce((current, stack) => setStackHeight(current, stack.suit, 5), state);
    },
  },

  lose: {
    label: "Lose now (burn the last fuse)",
    group: "End",
    toolbar: "Lose",
    fields: () => [],
    apply(state) {
      requireInProgress(state);
      return { ...state, fuses: MAX_FUSES };
    },
  },
} satisfies Record<string, ShortcutDef>;

export type HanabiShortcutId = keyof typeof DEV_SHORTCUTS;
