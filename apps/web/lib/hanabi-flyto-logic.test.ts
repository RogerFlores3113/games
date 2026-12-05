import { describe, expect, it } from "vitest";
import {
  boxInside,
  flyToEventsForTransition,
  fitGhostInto,
  flyToFallbackSelector,
  flyToOverflowSelector,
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

describe("fly-to fallback landing (panel round 2)", () => {
  const stackEvent = { cardId: "c1", seatId: "seat-a", suit: "red", rank: 3, destination: "stack" } as const;
  const discardEvent = { cardId: "c7", seatId: "seat-a", suit: "blue", rank: 2, destination: "discard" } as const;

  it("a discard whose tile is behind the overflow badge aims at that badge; stacks have no badge", () => {
    expect(flyToOverflowSelector(discardEvent)).toBe('[data-testid="discard-overflow"]');
    expect(flyToOverflowSelector(stackEvent)).toBeNull();
  });

  it("never scales a ghost up to a whole container: a small card into a big pile stays its own size, centred", () => {
    const from = { left: 0, top: 0, width: 64, height: 78 };
    const pile = { left: 100, top: 200, width: 300, height: 100 };
    const box = fitGhostInto(from, pile);
    expect(box.width).toBe(64);
    expect(box.height).toBe(78);
    expect(box.left).toBe(100 + (300 - 64) / 2);
    expect(box.top).toBe(200 + (100 - 78) / 2);
    const g = ghostGeometry(from, box);
    expect(g.scaleX).toBe(1);
    expect(g.scaleY).toBe(1);
  });

  it("shrinks uniformly (aspect kept) to fit a smaller target such as the 33x45 badge", () => {
    const from = { left: 0, top: 0, width: 88, height: 100 };
    const badge = { left: 10, top: 20, width: 33, height: 45 };
    const box = fitGhostInto(from, badge);
    const g = ghostGeometry(from, box);
    expect(g.scaleX).toBeCloseTo(g.scaleY, 10);
    expect(g.scaleX).toBeLessThanOrEqual(1);
    expect(boxInside(box, badge)).toBe(true);
    expect(box.width).toBeCloseTo(33, 10);
  });

  it("scale is never above 1 and the box is always inside the container, across shapes", () => {
    const sources = [[20, 28], [64, 78], [132, 150], [1, 1]] as const;
    const containers = [[33, 45], [300, 60], [40, 400], [1000, 1000]] as const;
    for (const [fw, fh] of sources) {
      for (const [cw, ch] of containers) {
        const container = { left: 50, top: 60, width: cw, height: ch };
        const box = fitGhostInto({ left: 5, top: 5, width: fw, height: fh }, container);
        expect(box.width).toBeLessThanOrEqual(fw + 1e-9);
        expect(box.height).toBeLessThanOrEqual(fh + 1e-9);
        expect(boxInside(box, container)).toBe(true);
        expect(box.width / box.height).toBeCloseTo(fw / fh, 6);
      }
    }
  });

  it("a degenerate container leaves the ghost at its source size", () => {
    const box = fitGhostInto({ left: 0, top: 0, width: 40, height: 50 }, { left: 10, top: 10, width: 0, height: 0 });
    expect(box.width).toBe(40);
    expect(box.height).toBe(50);
  });
});
