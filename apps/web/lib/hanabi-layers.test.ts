// Stacking-order guard for the Hanabi board (lib/hanabi-layers.ts).
//
// The bug this pins: a teammate card's art was `z-index: 10` and its
// tile-colour tint `z-index: 11`, while the clue ring overlay and the clue
// pulse had no z-index at all, so both painted UNDER the opaque art and a
// teammate's clue ring was invisible. Separately, the end-of-game and
// expanded-discard overlays had no z-index, so the z-10 settings gear,
// photo credit and tile art painted over their scrims.
//
// This "web" vitest project has no real DOM, so the order is read from the
// server-rendered inline styles (renderToStaticMarkup) and compared.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { HanabiCardView, HanabiView } from "@games/rules";
import { BOARD_LAYER, CARD_LAYER } from "./hanabi-layers";
import type { CardFacts } from "./hanabi-visual-logic";
import { TeammateCard } from "../components/hanabi/TeammateCard";
import { OwnHandCard } from "../components/hanabi/OwnHandCard";
import { EndOverlay } from "../components/hanabi/EndOverlay";
import { DiscardOverlay } from "../components/hanabi/DiscardOverlay";
import { SettingsModal } from "../components/hanabi/SettingsModal";
import { CluePopover } from "../components/hanabi/CluePopover";

const RED_CLUED: CardFacts = {
  possibleSuits: ["red"],
  possibleRanks: [1, 2, 3, 4, 5],
  positiveClues: [{ type: "color", value: "red" }],
  negativeClues: [],
};

function view(overrides: Partial<HanabiView> = {}): HanabiView {
  return {
    variant: "base",
    yourSeatId: "seat-me",
    yourHand: [],
    otherHands: [],
    stacks: [
      { suit: "red", playedRanks: [1, 2] },
      { suit: "blue", playedRanks: [] },
    ],
    discard: [],
    discardOrder: [],
    clueTokens: 8,
    fuses: 0,
    deckCount: 0,
    finalTurnsRemaining: null,
    activeSeatId: "seat-me",
    isYourTurn: true,
    score: 2,
    history: [],
    ...overrides,
  } as HanabiView;
}

/** The inline z-index of the element whose opening tag carries `testId`. */
function zIndexOf(markup: string, testId: string): number {
  const tag = new RegExp(`<[a-z]+[^>]*data-testid="${testId}"[^>]*>`).exec(markup);
  expect(tag, `no element with data-testid="${testId}"`).not.toBeNull();
  const z = /z-index:(-?\d+)/.exec(tag![0]);
  expect(z, `data-testid="${testId}" has no inline z-index`).not.toBeNull();
  return Number(z![1]);
}

describe("hanabi-layers", () => {
  it("names a strictly increasing order inside a card tile and across the page", () => {
    expect(CARD_LAYER.art).toBeLessThan(CARD_LAYER.tint);
    expect(CARD_LAYER.tint).toBeLessThan(CARD_LAYER.hint);
    expect(CARD_LAYER.hint).toBeLessThan(CARD_LAYER.pulse);
    expect(CARD_LAYER.label).toBeGreaterThan(CARD_LAYER.tint);

    expect(BOARD_LAYER.chrome).toBeLessThan(BOARD_LAYER.popover);
    expect(BOARD_LAYER.flyTo).toBeLessThan(BOARD_LAYER.overlay);
    expect(BOARD_LAYER.popover).toBeLessThan(BOARD_LAYER.overlay);
    expect(BOARD_LAYER.overlay).toBeLessThan(BOARD_LAYER.settings);
  });

  it("TeammateCard: the clue ring and the clue pulse paint above the card art and the tint, inside an isolated tile", () => {
    const card: HanabiCardView = { id: "t1", hidden: false, suit: "red", rank: 3, facts: RED_CLUED };
    const markup = renderToStaticMarkup(
      createElement(TeammateCard, {
        card,
        seatId: "seat-2",
        game: view({ otherHands: [{ seatId: "seat-2", cards: [card] }] }),
        ctx: { reconnecting: false, ended: false },
        justClued: true,
        open: false,
        onToggle: () => {},
        onGiveClue: () => {},
        hintsVisible: true,
      }),
    );

    const art = zIndexOf(markup, "card-identity");
    const tint = zIndexOf(markup, "tile-color-overlay-other-hand-card-t1");
    const hints = zIndexOf(markup, "other-hand-card-t1-hints");
    const pulse = zIndexOf(markup, "clue-pulse-other-hand-card-t1");
    expect(art).toBe(CARD_LAYER.art);
    expect(tint).toBeGreaterThan(art);
    expect(hints).toBeGreaterThan(tint);
    expect(pulse).toBeGreaterThan(hints);
    expect(markup).toContain('data-testid="hint-color-ring"');

    // The tile is its own stacking context, so its z-indexes never compete
    // with the board's overlays.
    expect(markup).toMatch(/data-testid="other-hand-card-t1"[^>]*style="[^"]*isolation:isolate/);
  });

  it("OwnHandCard: the clue ring, slot index and pulse paint above the card back and the tint, inside an isolated tile", () => {
    const markup = renderToStaticMarkup(
      createElement(OwnHandCard, {
        facts: RED_CLUED,
        slotNumber: 2,
        justClued: true,
        disabled: false,
        onKeyAction: () => {},
        dragging: false,
        dragOffset: null,
        onPointerDown: () => {},
        hintsVisible: true,
      }),
    );

    const tint = zIndexOf(markup, "tile-color-overlay-own-hand-slot-2");
    const hints = zIndexOf(markup, "own-hand-slot-2-hints");
    const index = zIndexOf(markup, "slot-index-own-hand-slot-2");
    const pulse = zIndexOf(markup, "clue-pulse-own-hand-slot-2");
    expect(hints).toBeGreaterThan(tint);
    expect(index).toBeGreaterThan(tint);
    expect(pulse).toBeGreaterThan(hints);
    expect(markup).toMatch(/data-testid="own-hand-slot-2"[^>]*style="[^"]*isolation:isolate/);

    // e2e's OWN_HAND_SLOT_SELECTOR prefix-matches "own-hand-slot-" and only
    // excludes "-hints": no other nested testid may start with that prefix.
    const prefixed = [...markup.matchAll(/data-testid="(own-hand-slot-[^"]*)"/g)].map((m) => m[1]);
    expect(prefixed.sort()).toEqual(["own-hand-slot-2", "own-hand-slot-2-hints"]);
  });

  it("the end and discard overlays sit above board chrome, tiles, popover and fly-to ghosts, and below the settings modal", () => {
    const end = renderToStaticMarkup(createElement(EndOverlay, { game: view() }));
    const discard = renderToStaticMarkup(
      createElement(DiscardOverlay, { discard: [] as HanabiView["discard"], variant: "base", onClose: () => {} }),
    );
    const settings = renderToStaticMarkup(
      createElement(SettingsModal, {
        open: true,
        onClose: () => {},
        muted: false,
        volume: 0.5,
        onToggleMute: () => {},
        onVolumeChange: () => {},
        keepHints: false,
        onToggleKeepHints: () => {},
        tileColorHex: null,
        onTileColorChange: () => {},
      }),
    );

    const endZ = zIndexOf(end, "end-overlay");
    const discardZ = zIndexOf(discard, "discard-overlay");
    const settingsZ = Number(/z-index:(\d+)/.exec(settings)![1]);

    expect(endZ).toBe(BOARD_LAYER.overlay);
    expect(discardZ).toBe(BOARD_LAYER.overlay);
    expect(settingsZ).toBe(BOARD_LAYER.settings);
    expect(endZ).toBeGreaterThan(BOARD_LAYER.chrome);
    expect(endZ).toBeGreaterThan(CARD_LAYER.pulse);
    expect(endZ).toBeGreaterThan(BOARD_LAYER.flyTo);
    expect(settingsZ).toBeGreaterThan(endZ);
  });

  it("the held own card and the move notice stay below the end and discard overlays", () => {
    expect(BOARD_LAYER.heldCard).toBeGreaterThan(BOARD_LAYER.chrome);
    expect(BOARD_LAYER.heldCard).toBeLessThan(BOARD_LAYER.overlay);
    expect(BOARD_LAYER.notice).toBeLessThan(BOARD_LAYER.overlay);

    const held = renderToStaticMarkup(
      createElement(OwnHandCard, {
        facts: RED_CLUED,
        slotNumber: 1,
        justClued: false,
        disabled: false,
        onKeyAction: () => {},
        dragging: false,
        dragOffset: null,
        onPointerDown: () => {},
        hintsVisible: false,
        sending: true,
      }),
    );
    expect(zIndexOf(held, "own-hand-slot-1")).toBe(BOARD_LAYER.heldCard);
  });

  it("the clue popover's z-20 class matches BOARD_LAYER.popover", () => {
    const markup = renderToStaticMarkup(
      createElement(CluePopover, {
        suit: "red",
        rank: 3,
        colorDisabled: false,
        rankDisabled: false,
        colorRow: null,
        colorOffered: true,
        onGiveColor: () => {},
        onGiveRank: () => {},
      }),
    );
    expect(markup).toContain(`z-${BOARD_LAYER.popover}`);
  });
});
