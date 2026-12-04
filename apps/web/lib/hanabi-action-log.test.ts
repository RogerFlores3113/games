import { describe, expect, it } from "vitest";
import {
  cardCountLabel,
  clueValueLabel,
  describeHistoryEntry,
  discardOverflow,
  lostFuseSlots,
  misplayedCardIds,
  newlyMisplayedCardIds,
  recentActionLog,
  slotListLabel,
  touchedSlotsInHand,
  type ActionLogContext,
} from "./hanabi-action-log";
import type { HistoryEntry } from "./hanabi-visual-logic";

const NAMES: Record<string, string> = { "seat-a": "Ana", "seat-b": "Ben", "seat-c": "Cy" };
const CTX: ActionLogContext = { labelFor: (id) => NAMES[id] ?? "…", youSeatId: "seat-c" };

const play = (o: Partial<Extract<HistoryEntry, { type: "play" }>> = {}): HistoryEntry => ({
  turn: 0,
  type: "play",
  seatId: "seat-a",
  cardId: "p1",
  suit: "red",
  rank: 3,
  success: true,
  ...o,
});
const discard = (o: Partial<Extract<HistoryEntry, { type: "discard" }>> = {}): HistoryEntry => ({
  turn: 0,
  type: "discard",
  seatId: "seat-b",
  cardId: "d1",
  suit: "white",
  rank: 1,
  ...o,
});
const clue = (o: Partial<Extract<HistoryEntry, { type: "clue" }>> = {}): HistoryEntry => ({
  turn: 0,
  type: "clue",
  seatId: "seat-c",
  targetSeatId: "seat-a",
  clue: { type: "color", value: "green" },
  touchedCardIds: ["x1", "x2"],
  ...o,
});
const draw = (o: Partial<Extract<HistoryEntry, { type: "draw" }>> = {}): HistoryEntry => ({
  turn: 0,
  type: "draw",
  seatId: "seat-a",
  cardId: "n1",
  ...o,
});

describe("hanabi-action-log: labels", () => {
  it("counts cards in the singular and plural", () => {
    expect(cardCountLabel(1)).toBe("1 card");
    expect(cardCountLabel(2)).toBe("2 cards");
    expect(cardCountLabel(0)).toBe("0 cards");
  });

  it("names a colour clue by its suit label and a rank clue in the plural", () => {
    expect(clueValueLabel({ type: "color", value: "red" })).toBe("Red");
    expect(clueValueLabel({ type: "rank", value: 3 })).toBe("3s");
    expect(clueValueLabel({ type: "rank", value: 1 })).toBe("1s");
  });
});

describe("hanabi-action-log: describeHistoryEntry", () => {
  it("a successful play reads '{name} played {Suit} {rank}' with the play tone", () => {
    expect(describeHistoryEntry(play(), 4, CTX)).toEqual({ key: "4", text: "Ana played Red 3", tone: "play" });
  });

  it("a misplay names the card and the lost fuse, with its own tone distinct from a discard", () => {
    const line = describeHistoryEntry(play({ seatId: "seat-b", suit: "blue", rank: 4, success: false }), 0, CTX);
    expect(line?.text).toBe("Ben misplayed Blue 4: fuse lost");
    expect(line?.tone).toBe("misplay");
  });

  it("a discard reads '{name} discarded {Suit} {rank}'", () => {
    expect(describeHistoryEntry(discard(), 0, CTX)?.text).toBe("Ben discarded White 1");
    expect(describeHistoryEntry(discard(), 0, CTX)?.tone).toBe("discard");
  });

  it("a clue names giver, target, value and how many cards it touched", () => {
    expect(describeHistoryEntry(clue({ seatId: "seat-a", targetSeatId: "seat-b" }), 0, CTX)?.text).toBe(
      "Ana told Ben: Green, 2 cards",
    );
    expect(
      describeHistoryEntry(
        clue({ seatId: "seat-b", targetSeatId: "seat-a", clue: { type: "rank", value: 3 }, touchedCardIds: ["x"] }),
        0,
        CTX,
      )?.text,
    ).toBe("Ben told Ana: 3s, 1 card");
  });

  it("the viewer is 'You' as the actor and 'you' as the target", () => {
    expect(describeHistoryEntry(clue(), 0, CTX)?.text).toBe("You told Ana: Green, 2 cards");
    expect(describeHistoryEntry(clue({ seatId: "seat-a", targetSeatId: "seat-c" }), 0, CTX)?.text).toBe(
      "Ana told you: Green, 2 cards",
    );
    expect(describeHistoryEntry(play({ seatId: "seat-c" }), 0, CTX)?.text).toBe("You played Red 3");
  });

  it("a spectator (no seat) sees every actor by name", () => {
    const spectator: ActionLogContext = { ...CTX, youSeatId: null };
    expect(describeHistoryEntry(clue(), 0, spectator)?.text).toBe("Cy told Ana: Green, 2 cards");
  });

  it("a clue to the viewer names the touched slots from the viewer's own hand order", () => {
    const withHand: ActionLogContext = { ...CTX, yourHandIds: ["h1", "h2", "h3", "h4"] };
    const toYou = clue({ seatId: "seat-b", targetSeatId: "seat-c", touchedCardIds: ["h4", "h2"] });
    expect(describeHistoryEntry(toYou, 0, withHand)?.text).toBe("Ben told you: Green, slots 2 and 4");
    const one = clue({ seatId: "seat-b", targetSeatId: "seat-c", clue: { type: "rank", value: 1 }, touchedCardIds: ["h3"] });
    expect(describeHistoryEntry(one, 0, withHand)?.text).toBe("Ben told you: 1s, slot 3");
    // A touched card that has since left the hand: no stale slot, the count instead.
    const gone = clue({ seatId: "seat-b", targetSeatId: "seat-c", touchedCardIds: ["h2", "played"] });
    expect(describeHistoryEntry(gone, 0, withHand)?.text).toBe("Ben told you: Green, 2 cards");
    // A clue to someone else never names slots.
    expect(describeHistoryEntry(clue({ touchedCardIds: ["h1"] }), 0, withHand)?.text).toBe("You told Ana: Green, 1 card");
  });

  it("slotListLabel and touchedSlotsInHand", () => {
    expect(slotListLabel([3])).toBe("slot 3");
    expect(slotListLabel([2, 4])).toBe("slots 2 and 4");
    expect(slotListLabel([1, 2, 5])).toBe("slots 1, 2 and 5");
    expect(touchedSlotsInHand(["b", "a"], ["a", "b", "c"])).toEqual([1, 2]);
    expect(touchedSlotsInHand(["z"], ["a"])).toBeNull();
    expect(touchedSlotsInHand(["a"], undefined)).toBeNull();
    expect(touchedSlotsInHand([], ["a"])).toBeNull();
  });

  it("a draw is never logged — it is the one entry that is not public", () => {
    expect(describeHistoryEntry(draw(), 0, CTX)).toBeNull();
  });

  it("never names a card id: the text is built only from public fields", () => {
    const line = describeHistoryEntry(clue({ touchedCardIds: ["secret-id-1", "secret-id-2"] }), 0, CTX);
    expect(line?.text).not.toContain("secret-id");
  });
});

describe("hanabi-action-log: recentActionLog", () => {
  it("returns the newest non-draw moves first, skipping draws, capped at the limit", () => {
    const history = [clue(), play(), draw(), discard(), draw(), play({ success: false, cardId: "m1" }), draw()];
    const lines = recentActionLog(history, CTX, 3);
    expect(lines.map((l) => l.tone)).toEqual(["misplay", "discard", "play"]);
    expect(lines.map((l) => l.key)).toEqual(["5", "3", "1"]);
  });

  it("is empty for an empty history", () => {
    expect(recentActionLog([], CTX)).toEqual([]);
  });

  it("returns fewer lines than the limit when the game is young", () => {
    expect(recentActionLog([clue(), draw()], CTX, 3)).toHaveLength(1);
  });
});

describe("hanabi-action-log: newlyMisplayedCardIds", () => {
  it("is empty on the first view (null baseline, D-29: no replay on refresh)", () => {
    expect(newlyMisplayedCardIds(null, [play({ success: false })])).toEqual([]);
  });

  it("returns the ids of misplays among the new entries only", () => {
    const prev = [play({ success: false, cardId: "old" })];
    const next = [...prev, clue(), play({ success: false, cardId: "m1" }), draw()];
    expect(newlyMisplayedCardIds(prev, next)).toEqual(["m1"]);
  });

  it("ignores successful plays and discards", () => {
    expect(newlyMisplayedCardIds([], [play(), discard()])).toEqual([]);
  });
});

describe("hanabi-action-log: lostFuseSlots", () => {
  it("is empty on first render and when the count did not drop", () => {
    expect(lostFuseSlots(null, 2)).toEqual([]);
    expect(lostFuseSlots(2, 2)).toEqual([]);
    expect(lostFuseSlots(2, 3)).toEqual([]);
  });

  it("returns the slots that just emptied", () => {
    expect(lostFuseSlots(3, 2)).toEqual([2]);
    expect(lostFuseSlots(3, 1)).toEqual([1, 2]);
    expect(lostFuseSlots(1, 0)).toEqual([0]);
  });
});

describe("hanabi-action-log: discardOverflow", () => {
  it("shows every tile when the pile fits", () => {
    expect(discardOverflow(0, 24)).toEqual({ start: 0, visible: 0, hidden: 0 });
    expect(discardOverflow(24, 24)).toEqual({ start: 0, visible: 24, hidden: 0 });
  });

  it("gives up one cell to a '+N earlier' badge and shows the NEWEST tiles when the pile overflows", () => {
    expect(discardOverflow(25, 24)).toEqual({ start: 2, visible: 23, hidden: 2 });
    expect(discardOverflow(30, 24)).toEqual({ start: 7, visible: 23, hidden: 7 });
    // The newest tile (the last in the shared order) is always visible.
    const { start, visible } = discardOverflow(30, 24);
    expect(start + visible).toBe(30);
  });
});

describe("hanabi-action-log: misplayedCardIds", () => {
  it("collects every failed play's card id, and nothing else", () => {
    const history = [
      play({ cardId: "ok" }),
      play({ cardId: "m1", success: false }),
      discard({ cardId: "d" }),
      clue(),
      draw(),
      play({ cardId: "m2", success: false }),
    ];
    expect([...misplayedCardIds(history)]).toEqual(["m1", "m2"]);
    expect(misplayedCardIds([]).size).toBe(0);
  });
});
