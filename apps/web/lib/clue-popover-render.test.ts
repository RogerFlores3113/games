// D-05..D-08 (Phase 7 07-03, owner-confirmed 2026-09-18): render proof that a
// rainbow tile's quick-clue popover shows exactly the five nameable colours
// as a row (never a "Rainbow" option, never a single disabled button), while
// every other tile (base, Black, a non-rainbow Rainbow-variant card) keeps
// today's single colour button unchanged.
//
// Fixture shape copied locally from own-hand-render.test.ts's baseView (do
// not import across test files, per that file's own comment).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { HanabiCardView, HanabiView } from "@games/rules";
import { TeammateCard } from "../components/hanabi/TeammateCard";
import { CluePreviewContext } from "../components/hanabi/CluePopover";

function baseView(overrides: Partial<HanabiView> = {}): HanabiView {
  return {
    variant: "base",
    yourSeatId: "seat-me",
    yourHand: [],
    otherHands: [{ seatId: "seat-2", cards: [] }],
    stacks: [],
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

type Facts = HanabiCardView["facts"];

const UNCLUED: Facts = {
  possibleSuits: ["red", "yellow", "green", "blue", "white"],
  possibleRanks: [1, 2, 3, 4, 5],
  positiveClues: [],
  negativeClues: [],
};

function card(overrides: Partial<HanabiCardView> = {}): HanabiCardView {
  return { id: "c1", hidden: false, suit: "red", rank: 3, facts: UNCLUED, ...overrides };
}

/** Renders TeammateCard directly with its popover forced open, and slices
 * out just the popover fragment (from `data-testid="tile-clue-popover"`
 * through the matching close of that div) so assertions can't accidentally
 * match unrelated markup elsewhere in the tile. */
function renderPopover(view: HanabiView, cardView: HanabiCardView): string {
  // disabledReasonFor's clue branch derives touch count from
  // `view.otherHands` (clueTouchCountForTarget), not from the `card` prop
  // alone — the rendered card must also appear in the view's own hand data
  // for rank/colour legality to resolve as "touches something".
  const viewWithCard: HanabiView = { ...view, otherHands: [{ seatId: "seat-2", cards: [cardView] }] };
  const markup = renderToStaticMarkup(
    createElement(TeammateCard, {
      card: cardView,
      seatId: "seat-2",
      game: viewWithCard,
      ctx: { reconnecting: false, ended: false },
      justClued: false,
      open: true,
      onToggle: () => {},
      onGiveClue: () => {},
      hintsVisible: true,
      tileColor: undefined,
    }),
  );
  const start = markup.indexOf('data-testid="tile-clue-popover"');
  expect(start).toBeGreaterThan(-1);
  // Back up to the start of that div's own opening tag.
  const tagStart = markup.lastIndexOf("<div", start);
  return markup.slice(tagStart);
}

describe("clue popover render (D-05..D-08)", () => {
  it("rainbow view, visible rainbow card: exactly five tile-clue-color-{suit} row entries in cluableColors order, no single tile-clue-color button, no Rainbow option", () => {
    const view = baseView({ variant: "rainbow" });
    const fragment = renderPopover(view, card({ suit: "rainbow", rank: 2 }));

    expect(fragment).toContain('data-testid="clue-color-row"');
    expect(fragment).not.toContain('data-testid="tile-clue-color"');
    expect(fragment).not.toContain('data-testid="tile-clue-color-rainbow"');
    expect(fragment).not.toContain("Rainbow");
    expect(fragment).not.toContain('aria-label="Give a Rainbow clue"');

    const order = ["red", "yellow", "green", "blue", "white"];
    const indices = order.map((suit) => fragment.indexOf(`data-testid="tile-clue-color-${suit}"`));
    for (const idx of indices) expect(idx).toBeGreaterThan(-1);
    for (let i = 1; i < indices.length; i++) {
      const current = indices[i];
      const previous = indices[i - 1];
      expect(current).toBeDefined();
      expect(previous).toBeDefined();
      expect(current as number).toBeGreaterThan(previous as number);
    }

    expect(fragment).toContain('aria-label="Give a Red clue"');
    expect(fragment).toContain('aria-label="Give a Yellow clue"');
    expect(fragment).toContain('aria-label="Give a Green clue"');
    expect(fragment).toContain('aria-label="Give a Blue clue"');
    expect(fragment).toContain('aria-label="Give a White clue"');

    // Rank button still follows the row, bold, unchanged.
    expect(fragment).toContain('data-testid="tile-clue-rank"');
    expect(fragment.indexOf('data-testid="clue-color-row"')).toBeLessThan(fragment.indexOf('data-testid="tile-clue-rank"'));
  });

  it("rainbow view, red card: single tile-clue-color button labelled Red, no row (D-06)", () => {
    const view = baseView({ variant: "rainbow" });
    const fragment = renderPopover(view, card({ suit: "red", rank: 3 }));

    expect(fragment).toContain('data-testid="tile-clue-color"');
    expect(fragment).not.toContain('data-testid="clue-color-row"');
    expect(fragment).toContain(">Red<");
  });

  it("black view, rainbow card: a five-entry colour row (no Black, no Rainbow entry) (owner gap closure, 2026-09-18)", () => {
    const view = baseView({ variant: "black" });
    const fragment = renderPopover(view, card({ suit: "rainbow", rank: 2 }));

    expect(fragment).toContain('data-testid="clue-color-row"');
    expect(fragment).not.toContain('data-testid="tile-clue-color"');
    expect(fragment).not.toContain('data-testid="tile-clue-color-rainbow"');
    expect(fragment).not.toContain('data-testid="tile-clue-color-black"');

    const order = ["red", "yellow", "green", "blue", "white"];
    const indices = order.map((suit) => fragment.indexOf(`data-testid="tile-clue-color-${suit}"`));
    for (const idx of indices) expect(idx).toBeGreaterThan(-1);
    for (let i = 1; i < indices.length; i++) {
      const current = indices[i];
      const previous = indices[i - 1];
      expect(current).toBeDefined();
      expect(previous).toBeDefined();
      expect(current as number).toBeGreaterThan(previous as number);
    }

    expect(fragment).toContain('aria-label="Give a Red clue"');
    expect(fragment).toContain('aria-label="Give a Yellow clue"');
    expect(fragment).toContain('aria-label="Give a Green clue"');
    expect(fragment).toContain('aria-label="Give a Blue clue"');
    expect(fragment).toContain('aria-label="Give a White clue"');
    expect(fragment).not.toContain('aria-label="Give a Black clue"');

    // Rank button still follows the row.
    expect(fragment).toContain('data-testid="tile-clue-rank"');
    expect(fragment.indexOf('data-testid="clue-color-row"')).toBeLessThan(fragment.indexOf('data-testid="tile-clue-rank"'));
  });

  it("black view, black card: no colour element at all, only tile-clue-rank (owner gap closure, 2026-09-18: 'you cannot hint at the color black')", () => {
    const view = baseView({ variant: "black" });
    const fragment = renderPopover(view, card({ suit: "black", rank: 1 }));

    expect(fragment).not.toContain('data-testid="tile-clue-color"');
    expect(fragment).not.toContain('data-testid="clue-color-row"');
    expect(fragment).not.toContain('aria-label="Give a Black clue"');
    expect(fragment).toContain('data-testid="tile-clue-rank"');
  });

  // Panel round 1 updated this pin: the single colour button now also
  // carries data-clue-value, a tooltip, whitespace-nowrap and a touch-count
  // suffix ("Red (1 card)"). Its role, testid, accessible name, suit hue
  // and disabled styling are what this still pins.
  it("base view, red card: single colour button keeps its role, name, suit hue and disabled styling", () => {
    const view = baseView({ variant: "base" });
    const fragment = renderPopover(view, card({ suit: "red", rank: 3 }));

    expect(fragment).not.toContain('data-testid="clue-color-row"');
    expect(fragment).toMatch(
      /<button type="button" role="menuitem" data-testid="tile-clue-color" data-clue-value="red" aria-label="Give a Red clue" title="[^"]*" class="cursor-pointer whitespace-nowrap rounded px-\[length:var\(--space-xs\)\] py-\[length:var\(--space-xs\)\] text-\[length:var\(--text-label\)\] transition-colors hover:bg-\[var\(--color-bg\)\] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent" style="color:var\(--color-suit-red\);line-height:var\(--text-label--line-height\)"><span data-clue-label="">Red<\/span><span data-testid="clue-touch-count" class="font-normal"> \(1 card\)<\/span><\/button>/,
    );
  });

  it("panel round 1: each choice says how many of the teammate's cards it touches", () => {
    const red3 = card({ id: "c1", suit: "red", rank: 3 });
    const red1 = card({ id: "c2", suit: "red", rank: 1 });
    const blue3 = card({ id: "c3", suit: "blue", rank: 3 });
    const view = baseView({ otherHands: [{ seatId: "seat-2", cards: [red3, red1, blue3] }] });
    const markup = renderToStaticMarkup(
      createElement(TeammateCard, {
        card: red3,
        seatId: "seat-2",
        game: view,
        ctx: { reconnecting: false, ended: false, labelFor: () => "Bianca" },
        justClued: false,
        open: true,
        onToggle: () => {},
        onGiveClue: () => {},
        hintsVisible: true,
      }),
    );
    expect(markup).toMatch(/data-testid="tile-clue-color"[^>]*>.*?>Red<\/span><span[^>]*> \(2 cards\)<\/span>/);
    expect(markup).toMatch(/data-testid="tile-clue-rank"[^>]*>.*?>3s<\/span><span[^>]*> \(2 cards\)<\/span>/);
    expect(markup).toContain('title="Tell Bianca which of their cards are Red (touches 2 cards)"');
    expect(markup).toContain('data-clue-value="3"');
    // Accessible names are unchanged.
    expect(markup).toContain('aria-label="Give a Red clue"');
    expect(markup).toContain('aria-label="Give a 3 clue"');
  });

  it("panel round 1: the rainbow row uses the compact '(n)' count per colour", () => {
    const view = baseView({ variant: "rainbow" });
    const fragment = renderPopover(view, card({ suit: "rainbow", rank: 2 }));
    expect(fragment).toMatch(/data-testid="tile-clue-color-red"[^>]*>.*?>Red<\/span><span[^>]*> \(1\)<\/span>/);
  });

  it("panel round 1: still no disabled-reason text when the choices are disabled (UAT gap 15)", () => {
    const fragment = renderPopover(baseView({ isYourTurn: false }), card({ suit: "red", rank: 3 }));
    expect(fragment).not.toMatch(/Not your turn|No clue tokens|Reconnecting/);
  });

  it("rainbow view, rainbow card, isYourTurn true and clueTokens > 0: all five row entries enabled", () => {
    const view = baseView({ variant: "rainbow", isYourTurn: true, clueTokens: 8 });
    const fragment = renderPopover(view, card({ suit: "rainbow", rank: 2 }));
    for (const suit of ["red", "yellow", "green", "blue", "white"]) {
      const buttonStart = fragment.indexOf(`data-testid="tile-clue-color-${suit}"`);
      const tagStart = fragment.lastIndexOf("<button", buttonStart);
      const tagEnd = fragment.indexOf(">", buttonStart);
      const tag = fragment.slice(tagStart, tagEnd);
      expect(tag).not.toMatch(/\sdisabled=/);
    }
    expect(fragment).not.toMatch(/reason|Not your turn|Reconnecting|ended/i);
  });

  it("rainbow view, rainbow card, isYourTurn false: all five row entries disabled, matching the rank button's own disabled state (D-07), no disabled-reason text", () => {
    const view = baseView({ variant: "rainbow", isYourTurn: false });
    const fragment = renderPopover(view, card({ suit: "rainbow", rank: 2 }));
    for (const suit of ["red", "yellow", "green", "blue", "white"]) {
      const buttonStart = fragment.indexOf(`data-testid="tile-clue-color-${suit}"`);
      const tagStart = fragment.lastIndexOf("<button", buttonStart);
      const tagEnd = fragment.indexOf(">", buttonStart);
      const tag = fragment.slice(tagStart, tagEnd);
      expect(tag).toMatch(/\sdisabled=/);
    }
    const rankTagStart = fragment.lastIndexOf("<button", fragment.indexOf('data-testid="tile-clue-rank"'));
    const rankTagEnd = fragment.indexOf(">", fragment.indexOf('data-testid="tile-clue-rank"'));
    expect(fragment.slice(rankTagStart, rankTagEnd)).toMatch(/\sdisabled=/);
    expect(fragment).not.toMatch(/Not your turn|Reconnecting|game has ended/);
  });

  it("rainbow view, rainbow card, clueTokens 0: all five row entries disabled too", () => {
    const view = baseView({ variant: "rainbow", clueTokens: 0 });
    const fragment = renderPopover(view, card({ suit: "rainbow", rank: 2 }));
    for (const suit of ["red", "yellow", "green", "blue", "white"]) {
      const buttonStart = fragment.indexOf(`data-testid="tile-clue-color-${suit}"`);
      const tagStart = fragment.lastIndexOf("<button", buttonStart);
      const tagEnd = fragment.indexOf(">", buttonStart);
      const tag = fragment.slice(tagStart, tagEnd);
      expect(tag).toMatch(/\sdisabled=/);
    }
  });
});

describe("panel round 1: clue touch preview and the closed-tile cursor", () => {
  function renderTile(
    cardView: HanabiCardView,
    view: HanabiView,
    preview: { cardIds: ReadonlySet<string>; color: string } | null,
    open = false,
  ): string {
    return renderToStaticMarkup(
      createElement(
        CluePreviewContext.Provider,
        { value: { preview, setPreview: () => {} } },
        createElement(TeammateCard, {
          card: cardView,
          seatId: "seat-2",
          game: { ...view, otherHands: [{ seatId: "seat-2", cards: [cardView] }] },
          ctx: { reconnecting: false, ended: false },
          justClued: false,
          open,
          onToggle: () => {},
          onGiveClue: () => {},
          hintsVisible: true,
        }),
      ),
    );
  }

  it("a card in the previewed set gets a dashed outline in the clue's colour on its outer wrapper", () => {
    const markup = renderTile(card({ id: "c1" }), baseView(), {
      cardIds: new Set(["c1"]),
      color: "var(--color-suit-red)",
    });
    expect(markup).toMatch(
      /data-clue-tile="c1" data-clue-preview="true"[^>]*style="outline:2px dashed var\(--color-suit-red\);outline-offset:2px"/,
    );
  });

  it("a card outside the previewed set, or with no preview, renders no outline", () => {
    const other = renderTile(card({ id: "c1" }), baseView(), { cardIds: new Set(["c9"]), color: "var(--color-suit-red)" });
    expect(other).not.toContain("data-clue-preview");
    expect(other).not.toContain("outline:2px dashed");
    expect(renderTile(card({ id: "c1" }), baseView(), null)).not.toContain("outline:2px dashed");
  });

  it("a tile whose popover cannot open (not your turn, no clue tokens) shows the default cursor, not a pointer", () => {
    const notYourTurn = renderTile(card(), baseView({ isYourTurn: false }), null);
    const noTokens = renderTile(card(), baseView({ clueTokens: 0 }), null);
    const canClue = renderTile(card(), baseView(), null);
    expect(notYourTurn).toMatch(/data-testid="other-hand-card-c1"[^>]*style="[^"]*cursor:default/);
    expect(noTokens).toMatch(/data-testid="other-hand-card-c1"[^>]*style="[^"]*cursor:default/);
    expect(canClue).toMatch(/data-testid="other-hand-card-c1"[^>]*style="[^"]*cursor:pointer/);
  });
});
