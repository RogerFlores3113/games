// UI-07/D-11: rainbow's identity rests on two channels — a unique burst
// silhouette and a multicolour fill. Art v2 (owner, 2026-12-05): on card
// faces both now live in the PixelLab rainbow sprite (silhouette and colours
// pinned in burst-sprites.test.ts; the vector gradient remains as the
// fallback, pinned in firework-card-render.test.ts). This file proves the
// sprite is drawn, once per rank burst, at every real call site a rainbow
// face appears: teammate tile, played-stack slot, compact discard and the
// discard overlay. Mirrors the existing
// *-render.test.ts files' renderToStaticMarkup + string-assertion pattern —
// fixtures are copied locally, never imported across test files.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { HanabiCardView, HanabiView } from "@games/rules";
import { TeammateHand } from "../components/hanabi/Hand";
import { PlayedStack } from "../components/hanabi/PlayedStack";
import { Table } from "../components/hanabi/Table";
import { DiscardOverlay } from "../components/hanabi/DiscardOverlay";

// Copied verbatim (shape only) from own-hand-render.test.ts's baseView
// fixture — do not import across test files.
function baseView(overrides: Partial<HanabiView> = {}): HanabiView {
  return {
    variant: "rainbow",
    yourSeatId: "seat-me",
    yourHand: [],
    otherHands: [{ seatId: "seat-2", cards: [] }],
    stacks: [
      { suit: "red", playedRanks: [] },
      { suit: "yellow", playedRanks: [] },
      { suit: "green", playedRanks: [] },
      { suit: "blue", playedRanks: [] },
      { suit: "white", playedRanks: [] },
      { suit: "rainbow", playedRanks: [] },
    ],
    discard: [],
    discardOrder: [],
    clueTokens: 8,
    fuses: 0,
    deckCount: 40,
    finalTurnsRemaining: null,
    activeSeatId: "seat-me",
    isYourTurn: true,
    score: 0,
    history: [],
    ...overrides,
  };
}

const UNCLUED: HanabiCardView["facts"] = {
  possibleSuits: ["red", "yellow", "green", "blue", "white", "rainbow"],
  possibleRanks: [1, 2, 3, 4, 5],
  positiveClues: [],
  negativeClues: [],
};

const RAINBOW_CARD: HanabiCardView = { id: "rb1", hidden: false, suit: "rainbow", rank: 3, facts: UNCLUED };
const RED_CARD: HanabiCardView = { id: "rd1", hidden: false, suit: "red", rank: 3, facts: UNCLUED };

const RAINBOW_SPRITE = '<img src="/hanabi/bursts/rainbow.png"';

/** Art v2 (owner, 2026-12-05): a rainbow face's bursts are the PixelLab
 * rainbow sprite, whose pixels are multicoloured (pinned in
 * burst-sprites.test.ts). Asserts the sprite is drawn exactly `count`
 * times (one per rank burst). */
function assertRainbowSprite(markup: string, count: number): void {
  expect(markup.split(RAINBOW_SPRITE).length - 1).toBe(count);
}

describe("rainbow-art-render (UI-07/D-11)", () => {
  it("teammate tile: TeammateHand draws the rainbow sprite for a rainbow card", () => {
    const markup = renderToStaticMarkup(
      createElement(TeammateHand, {
        hand: { seatId: "seat-2", cards: [RAINBOW_CARD] },
        label: "Alex",
        connected: true,
        variant: "rainbow",
        isActive: false,
        justCluedIds: new Set<string>(),
        game: baseView({ otherHands: [{ seatId: "seat-2", cards: [RAINBOW_CARD] }] }),
        ctx: { reconnecting: false, ended: false },
        openCardId: null,
        onToggleCard: () => {},
        onGiveClue: () => {},
      }),
    );
    expect(markup).toContain('data-testid="other-hand-card-rb1"');
    assertRainbowSprite(markup, 3);
  });

  it("teammate tile control: a red card renders no rainbow sprite", () => {
    const markup = renderToStaticMarkup(
      createElement(TeammateHand, {
        hand: { seatId: "seat-2", cards: [RED_CARD] },
        label: "Alex",
        connected: true,
        variant: "rainbow",
        isActive: false,
        justCluedIds: new Set<string>(),
        game: baseView({ otherHands: [{ seatId: "seat-2", cards: [RED_CARD] }] }),
        ctx: { reconnecting: false, ended: false },
        openCardId: null,
        onToggleCard: () => {},
        onGiveClue: () => {},
      }),
    );
    expect(markup).not.toContain(RAINBOW_SPRITE);
    expect(markup).not.toContain("url(#");
  });

  it("played-stack slot: PlayedStack draws the rainbow sprite for a rainbow suit column", () => {
    const markup = renderToStaticMarkup(
      createElement(PlayedStack, { stack: { suit: "rainbow", playedRanks: [1, 2] }, nextRank: 3 }),
    );
    assertRainbowSprite(markup, 3);
  });

  it("played-stack slot control: a red suit column renders no rainbow sprite", () => {
    const markup = renderToStaticMarkup(
      createElement(PlayedStack, { stack: { suit: "red", playedRanks: [1, 2] }, nextRank: 3 }),
    );
    expect(markup).not.toContain(RAINBOW_SPRITE);
    expect(markup).not.toContain("url(#");
  });

  it("compact discard: Table draws the rainbow sprite for a rainbow card in the discard pile", () => {
    const game = baseView({
      discard: [{ id: "disc-rb", suit: "rainbow", rank: 4 }],
      discardOrder: ["disc-rb"],
    });
    const markup = renderToStaticMarkup(createElement(Table, { game, dropStatus: null }));
    expect(markup).toContain('data-testid="discard-tile-disc-rb"');
    assertRainbowSprite(markup, 4);
  });

  it("compact discard control: Table renders no rainbow sprite for a red card in the discard pile", () => {
    const game = baseView({
      discard: [{ id: "disc-rd", suit: "red", rank: 4 }],
      discardOrder: ["disc-rd"],
    });
    const markup = renderToStaticMarkup(createElement(Table, { game, dropStatus: null }));
    expect(markup).toContain('data-testid="discard-tile-disc-rd"');
    expect(markup).not.toContain(RAINBOW_SPRITE);
    expect(markup).not.toContain("url(#");
  });

  it("discard overlay: DiscardOverlay draws the rainbow sprite for a rainbow card", () => {
    const discard: HanabiView["discard"] = [{ id: "ov-rb", suit: "rainbow", rank: 5 }];
    const markup = renderToStaticMarkup(
      createElement(DiscardOverlay, { discard, variant: "rainbow", onClose: () => {} }),
    );
    expect(markup).toContain('data-testid="discard-overlay-card"');
    assertRainbowSprite(markup, 5);
  });

  it("discard overlay control: a red card renders no rainbow sprite", () => {
    const discard: HanabiView["discard"] = [{ id: "ov-rd", suit: "red", rank: 5 }];
    const markup = renderToStaticMarkup(
      createElement(DiscardOverlay, { discard, variant: "rainbow", onClose: () => {} }),
    );
    expect(markup).toContain('data-testid="discard-overlay-card"');
    expect(markup).not.toContain(RAINBOW_SPRITE);
    expect(markup).not.toContain("url(#");
  });
});
