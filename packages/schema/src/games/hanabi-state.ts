import { z } from "zod";

// The WHOLE HanabiState, every hand and the deck order included. Dev mode
// only: the worker parses an edited or saved state with this before the
// rules engine's own invariant check (`dev.check`). It never validates
// anything sent to a player. A field-for-field mirror of packages/rules's
// HanabiState (hanabi/state.ts, history.ts); apps/worker/src/game-registration.ts
// asserts at compile time that a parsed value is a HanabiState, so a change
// to HanabiState fails to compile until this schema follows it.

const SuitSchema = z.enum(["red", "yellow", "green", "blue", "white", "rainbow", "black"]);
const RankSchema = z.literal([1, 2, 3, 4, 5]);

const ClueSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("color"), value: SuitSchema }),
  z.strictObject({ type: z.literal("rank"), value: RankSchema }),
]);

const CardSchema = z.strictObject({ id: z.string().min(1), suit: SuitSchema, rank: RankSchema });

const ClueFactsSchema = z.strictObject({
  possibleSuits: z.array(SuitSchema),
  possibleRanks: z.array(RankSchema),
  positiveClues: z.array(ClueSchema),
  negativeClues: z.array(ClueSchema),
});

const HistoryEntrySchema = z.discriminatedUnion("type", [
  z.strictObject({
    turn: z.number().int().nonnegative(),
    type: z.literal("play"),
    seatId: z.string(),
    cardId: z.string().min(1),
    suit: SuitSchema,
    rank: RankSchema,
    success: z.boolean(),
  }),
  z.strictObject({
    turn: z.number().int().nonnegative(),
    type: z.literal("discard"),
    seatId: z.string(),
    cardId: z.string().min(1),
    suit: SuitSchema,
    rank: RankSchema,
  }),
  z.strictObject({
    turn: z.number().int().nonnegative(),
    type: z.literal("clue"),
    seatId: z.string(),
    targetSeatId: z.string(),
    clue: ClueSchema,
    touchedCardIds: z.array(z.string().min(1)),
  }),
  z.strictObject({
    turn: z.number().int().nonnegative(),
    type: z.literal("draw"),
    seatId: z.string(),
    cardId: z.string().min(1),
  }),
]);

export const HanabiStateSchema = z.strictObject({
  variant: z.enum(["base", "rainbow", "black"]),
  seatIds: z.array(z.string().min(1)).min(2).max(5),
  turnIndex: z.number().int().nonnegative(),
  hands: z.array(
    z.strictObject({
      seatId: z.string().min(1),
      slots: z.array(z.strictObject({ card: CardSchema, facts: ClueFactsSchema })),
    }),
  ),
  deck: z.array(CardSchema),
  stacks: z.array(z.strictObject({ suit: SuitSchema, playedRanks: z.array(RankSchema).max(5) })),
  discard: z.array(CardSchema),
  discardOrder: z.array(z.string().min(1)),
  clueTokens: z.number().int(),
  fuses: z.number().int(),
  finalTurnsRemaining: z.number().int().nullable(),
  history: z.array(HistoryEntrySchema),
});
export type HanabiStateWire = z.infer<typeof HanabiStateSchema>;
