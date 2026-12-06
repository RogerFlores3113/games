import { describe, expect, it } from "vitest";
import { arrivedIds, flipOffset, flipOffsets, indexShifts, pitchFromLefts, subtractOffset } from "./flip";

describe("flipOffset", () => {
  it("is first minus last, in board px", () => {
    expect(flipOffset({ left: 300, top: 50 }, { left: 100, top: 40 }, 1)).toEqual({ dx: 200, dy: 10 });
  });

  it("divides screen px by the board zoom (UAT gaps 27/28)", () => {
    expect(flipOffset({ left: 300, top: 0 }, { left: 0, top: 0 }, 1.5)).toEqual({ dx: 200, dy: 0 });
  });

  it("is null for a move under half a board pixel", () => {
    expect(flipOffset({ left: 100.3, top: 10 }, { left: 100, top: 10.2 }, 1)).toBeNull();
  });
});

describe("flipOffsets", () => {
  it("covers only ids present in both maps and skips the unmoved", () => {
    const first = new Map([
      ["a", { left: 0, top: 0 }],
      ["b", { left: 100, top: 0 }],
      ["gone", { left: 200, top: 0 }],
    ]);
    const last = new Map([
      ["a", { left: 100, top: 0 }],
      ["b", { left: 100, top: 0 }],
      ["new", { left: 0, top: 0 }],
    ]);
    expect(flipOffsets(first, last, 1)).toEqual(new Map([["a", { dx: -100, dy: 0 }]]));
  });
});

describe("subtractOffset", () => {
  it("leaves the part of a card's move its slot does not cover", () => {
    expect(subtractOffset({ dx: 150, dy: -20 }, { dx: 100, dy: 0 })).toEqual({ dx: 50, dy: -20 });
  });

  it("treats a missing inner offset as zero", () => {
    expect(subtractOffset({ dx: 5, dy: 0 }, null)).toEqual({ dx: 5, dy: 0 });
  });

  it("is null when the slot covers the whole move", () => {
    expect(subtractOffset({ dx: 100, dy: 0 }, { dx: 100, dy: 0 })).toBeNull();
  });
});

describe("arrivedIds", () => {
  it("lists ids that were not shown before, in their new order", () => {
    expect(arrivedIds(["a", "b", "c"], ["a", "x", "c", "y"])).toEqual(["x", "y"]);
  });

  it("never reports arrivals on the first view after mount or reconnect (D-29)", () => {
    expect(arrivedIds(null, ["a", "b"])).toEqual([]);
  });
});

describe("indexShifts", () => {
  it("is old index minus new index for each moved id", () => {
    // Endgame: slot 2 left the hand and nothing was drawn.
    expect(indexShifts(["a", "b", "c", "d"], ["a", "c", "d"])).toEqual(
      new Map([
        ["c", 1],
        ["d", 1],
      ]),
    );
  });

  it("is empty when the drawn card took the vacated slot", () => {
    expect(indexShifts(["a", "b", "c"], ["a", "x", "c"]).size).toBe(0);
  });

  it("is empty on the first view", () => {
    expect(indexShifts(null, ["a"]).size).toBe(0);
  });
});

describe("pitchFromLefts", () => {
  it("is the gap between the two left-most slots, whatever the input order", () => {
    expect(pitchFromLefts([300, 100, 200])).toBe(100);
  });

  it("is null with fewer than two slots", () => {
    expect(pitchFromLefts([100])).toBeNull();
  });
});
