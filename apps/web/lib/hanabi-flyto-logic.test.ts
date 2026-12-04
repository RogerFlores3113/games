import { describe, expect, it } from "vitest";
import {
  boxInside,
  flyToEventsForTransition,
  flyToFallbackSelector,
  flyToTargetSelector,
  ghostGeometry,
} from "./hanabi-flyto-logic";
import type { HistoryEntry } from "./hanabi-visual-logic";

function playEntry(overrides: Partial<Extract<HistoryEntry, { type: "play" }>> = {}): HistoryEntry {
  return {
    turn: 0,
    type: "play",
    seatId: "seat-a",
    cardId: "c1",
    suit: "red",
    rank: 1,
    success: true,
    ...overrides,
  };
}

function discardEntry(overrides: Partial<Extract<HistoryEntry, { type: "discard" }>> = {}): HistoryEntry {
  return {
    turn: 0,
    type: "discard",
    seatId: "seat-a",
    cardId: "c2",
    suit: "blue",
    rank: 2,
    ...overrides,
  };
}

function clueEntry(overrides: Partial<Extract<HistoryEntry, { type: "clue" }>> = {}): HistoryEntry {
  return {
    turn: 0,
    type: "clue",
    seatId: "seat-a",
    targetSeatId: "seat-b",
    clue: { type: "color", value: "red" },
    touchedCardIds: ["c1"],
    ...overrides,
  };
}

function drawEntry(overrides: Partial<Extract<HistoryEntry, { type: "draw" }>> = {}): HistoryEntry {
  return {
    turn: 0,
    type: "draw",
    seatId: "seat-a",
    cardId: "c3",
    ...overrides,
  };
}

describe("flyToEventsForTransition", () => {
  it("returns [] for the first view after mount/refresh/reconnect (prevHistory === null)", () => {
    expect(flyToEventsForTransition(null, [playEntry()])).toEqual([]);
  });

  it("a live successful play entry flies to the stack", () => {
    const prev: HistoryEntry[] = [];
    const next = [playEntry({ turn: 0 })];
    expect(flyToEventsForTransition(prev, next)).toEqual([
      { cardId: "c1", seatId: "seat-a", suit: "red", rank: 1, destination: "stack" },
    ]);
  });

  it("a live misplay (success false) flies to the discard pile", () => {
    const prev: HistoryEntry[] = [];
    const next = [playEntry({ turn: 0, success: false })];
    expect(flyToEventsForTransition(prev, next)).toEqual([
      { cardId: "c1", seatId: "seat-a", suit: "red", rank: 1, destination: "discard" },
    ]);
  });

  it("a live discard entry flies to the discard pile", () => {
    const prev: HistoryEntry[] = [];
    const next = [discardEntry({ turn: 0 })];
    expect(flyToEventsForTransition(prev, next)).toEqual([
      { cardId: "c2", seatId: "seat-a", suit: "blue", rank: 2, destination: "discard" },
    ]);
  });

  it("clue and draw entries produce no events", () => {
    const prev: HistoryEntry[] = [];
    const next = [clueEntry({ turn: 0 }), drawEntry({ turn: 1 })];
    expect(flyToEventsForTransition(prev, next)).toEqual([]);
  });

  it("the viewer's own drop also flies (panel r1: the dragger is no longer suppressed)", () => {
    const prev: HistoryEntry[] = [];
    const next = [playEntry({ turn: 0, cardId: "c1", seatId: "seat-me" })];
    expect(flyToEventsForTransition(prev, next)).toEqual([
      { cardId: "c1", seatId: "seat-me", suit: "red", rank: 1, destination: "stack" },
    ]);
  });

  it("two live entries produce two events in history order", () => {
    const prev = [playEntry({ turn: 0, cardId: "c1" })];
    const next = [
      playEntry({ turn: 0, cardId: "c1" }),
      discardEntry({ turn: 1, cardId: "c2" }),
      playEntry({ turn: 2, cardId: "c9", success: false }),
    ];
    expect(flyToEventsForTransition(prev, next)).toEqual([
      { cardId: "c2", seatId: "seat-a", suit: "blue", rank: 2, destination: "discard" },
      { cardId: "c9", seatId: "seat-a", suit: "red", rank: 1, destination: "discard" },
    ]);
  });
});

describe("fly-to landing targets (panel r1)", () => {
  const stackEvent = { cardId: "c1", seatId: "seat-a", suit: "red", rank: 3, destination: "stack" } as const;
  const discardEvent = { cardId: "c7", seatId: "seat-a", suit: "blue", rank: 2, destination: "discard" } as const;

  it("aims a play at its exact rank slot and a discard at its own tile", () => {
    expect(flyToTargetSelector(stackEvent)).toBe('[data-testid="played-stack-red-card-3"]');
    expect(flyToTargetSelector(discardEvent)).toBe('[data-testid="discard-tile-c7"]');
  });

  it("falls back to the whole stack column or pile", () => {
    expect(flyToFallbackSelector(stackEvent)).toBe('[data-testid="played-stack-red"]');
    expect(flyToFallbackSelector(discardEvent)).toBe('[data-testid="discard-pile"]');
  });
});

describe("ghostGeometry (panel r1)", () => {
  it("starts at the source's own size and scales to the destination's", () => {
    const g = ghostGeometry({ left: 100, top: 500, width: 132, height: 150 }, { left: 400, top: 120, width: 44, height: 50 });
    expect(g).toEqual({ left: 100, top: 500, width: 132, height: 150, dx: 300, dy: -380, scaleX: 1 / 3, scaleY: 1 / 3 });
  });

  it("never divides by a zero-size source", () => {
    const g = ghostGeometry({ left: 0, top: 0, width: 0, height: 0 }, { left: 10, top: 10, width: 20, height: 20 });
    expect(g.width).toBe(1);
    expect(g.scaleX).toBe(20);
  });
});

describe("boxInside (panel r1)", () => {
  const pile = { left: 0, top: 0, width: 200, height: 100 };

  it("is true for a tile within the pile (1px tolerance)", () => {
    expect(boxInside({ left: 10, top: 10, width: 40, height: 50 }, pile)).toBe(true);
    expect(boxInside({ left: -1, top: 0, width: 40, height: 101 }, pile)).toBe(true);
  });

  it("is false for a tile clipped out of the strip, or a zero-size rect", () => {
    expect(boxInside({ left: 10, top: 120, width: 40, height: 50 }, pile)).toBe(false);
    expect(boxInside({ left: 10, top: 10, width: 0, height: 0 }, pile)).toBe(false);
  });
});
