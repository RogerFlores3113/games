// Render contract for the end-of-game screen (EndOverlay.tsx).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { HanabiView } from "@games/rules";
import { EndOverlay } from "../components/hanabi/EndOverlay";
import { END_REVEAL_DELAY_MS, endRevealDelayFor } from "./hanabi-end-reveal";

const SOURCE_PATH = fileURLToPath(new URL("../components/hanabi/EndOverlay.tsx", import.meta.url));
const source = readFileSync(SOURCE_PATH, "utf-8");

function endedView(overrides: Partial<HanabiView> = {}): HanabiView {
  return {
    variant: "base",
    yourSeatId: "seat-2",
    yourHand: [],
    otherHands: [],
    stacks: [
      { suit: "red", playedRanks: [1, 2, 3, 4, 5] },
      { suit: "yellow", playedRanks: [1, 2, 3] },
      { suit: "green", playedRanks: [1, 2, 3, 4] },
      { suit: "blue", playedRanks: [] },
      { suit: "white", playedRanks: [1] },
    ],
    discard: [],
    discardOrder: [],
    clueTokens: 3,
    fuses: 3,
    deckCount: 10,
    finalTurnsRemaining: null,
    activeSeatId: "seat-1",
    isYourTurn: false,
    score: 13,
    history: [],
    ...overrides,
  } as HanabiView;
}

function textOf(markup: string, testId: string): string {
  const match = new RegExp(`data-testid="${testId}"[^>]*>(.*?)</(p|h2|a|button)>`).exec(markup);
  expect(match, `no ${testId}`).not.toBeNull();
  return match![1]!.replace(/<[^>]+>/g, "");
}

describe("end-overlay-render", () => {
  it("makes the score the headline: display size, 'N / max', with the accessible 'Final score:' prefix", () => {
    const markup = renderToStaticMarkup(createElement(EndOverlay, { game: endedView() }));
    expect(textOf(markup, "final-score")).toBe("Final score: 13 / 25");
    expect(markup).toMatch(/data-testid="final-score"[^>]*style="[^"]*font-size:var\(--text-display\)/);
  });

  it("shows a one-line verdict that starts with the engine's band", () => {
    const markup = renderToStaticMarkup(createElement(EndOverlay, { game: endedView() }));
    // 13/25 = 0.52 -> "Decent" per the engine's scoreBand.
    expect(textOf(markup, "final-verdict")).toMatch(/^Decent\. /);
    expect(textOf(markup, "end-reason")).toBe("Three fuses were lost.");
  });

  it("uses the variant's max score", () => {
    const markup = renderToStaticMarkup(createElement(EndOverlay, { game: endedView({ variant: "rainbow" }) }));
    expect(textOf(markup, "final-score")).toBe("Final score: 13 / 30");
  });

  it("non-host: no restart control, a 'waiting for {host}' status, and leaving is a secondary link", () => {
    const markup = renderToStaticMarkup(createElement(EndOverlay, { game: endedView(), hostLabel: "Sam" }));
    expect(markup).not.toContain("restart-lobby-button");
    expect(markup).toMatch(/data-testid="end-waiting-for-host" role="status"/);
    expect(textOf(markup, "end-waiting-for-host")).toBe("Waiting for Sam to start another game…");
    expect(markup).toMatch(/data-testid="new-game-link"/);
    expect(markup).toMatch(/href="\/"[^>]*data-testid="new-game-link"|data-testid="new-game-link"[^>]*href="\/"/);
    // The leave link is not the gold primary CTA any more.
    expect(markup).not.toMatch(/data-testid="new-game-link"[^>]*bg-\[var\(--color-accent\)\]/);
  });

  it("non-host without a known host label falls back to 'the host'", () => {
    const markup = renderToStaticMarkup(createElement(EndOverlay, { game: endedView() }));
    expect(textOf(markup, "end-waiting-for-host")).toBe("Waiting for the host to start another game…");
  });

  it("host: 'Back to lobby' is the primary action and there is no waiting line", () => {
    const markup = renderToStaticMarkup(
      createElement(EndOverlay, { game: endedView(), isHost: true, onRestartLobby: () => {} }),
    );
    expect(markup).toMatch(/data-testid="restart-lobby-button"[^>]*bg-\[var\(--color-accent\)\]/);
    expect(markup).not.toContain("end-waiting-for-host");
    expect(markup).toContain('data-testid="new-game-link"');
  });

  it("focuses the heading on open, never the navigating link", () => {
    const markup = renderToStaticMarkup(createElement(EndOverlay, { game: endedView() }));
    expect(markup).toMatch(/tabindex="-1"[^>]*id="game-over-heading"/);
    expect(source).toContain("headingRef.current?.focus()");
    expect(source).not.toMatch(/linkRef/);
  });

  it("stack glyphs are named by the suit's display label", () => {
    const markup = renderToStaticMarkup(createElement(EndOverlay, { game: endedView() }));
    expect(markup).toContain('aria-label="Red"');
    expect(markup).not.toContain('aria-label="red"');
  });
});

describe("end-overlay-render: live-end reveal (panel round 2)", () => {
  const GLOBALS_CSS = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf-8");
  const BOARD_SOURCE = readFileSync(
    fileURLToPath(new URL("../components/hanabi/HanabiBoard.tsx", import.meta.url)),
    "utf-8",
  );

  it("with no delay (mount/refresh of an ended game) it is shown at once, no fade", () => {
    const markup = renderToStaticMarkup(createElement(EndOverlay, { game: endedView() }));
    const open = /<div[^>]*data-testid="end-overlay"[^>]*>/.exec(markup)![0];
    expect(open).toContain('data-revealed="true"');
    expect(open).not.toContain("opacity:0");
    expect(open).not.toContain("end-overlay-reveal");
    expect(open).not.toContain("aria-hidden");
  });

  it("with a delay it mounts at once (testids present) but transparent and click-through", () => {
    const markup = renderToStaticMarkup(
      createElement(EndOverlay, { game: endedView(), revealDelayMs: END_REVEAL_DELAY_MS }),
    );
    const open = /<div[^>]*data-testid="end-overlay"[^>]*>/.exec(markup)![0];
    expect(open).toContain('data-revealed="false"');
    expect(open).toContain("opacity:0");
    expect(open).toContain("pointer-events:none");
    expect(open).toContain('aria-hidden="true"');
    expect(markup).toContain('data-testid="final-score"');
  });

  it("reveals after the delay with a fade, instantly under reduced motion, and focuses only once shown", () => {
    expect(source).toContain("prefersReducedMotion()");
    expect(source).toContain("setTimeout(() => setRevealed(true), revealDelayMs)");
    expect(source).toContain("clearTimeout(timer)");
    expect(source).toContain("if (revealed) headingRef.current?.focus();");
    expect(source).toContain('" end-overlay-reveal"');
    expect(GLOBALS_CSS).toMatch(/\.end-overlay-reveal \{\s*animation: end-overlay-fade-in/);
    expect(GLOBALS_CSS).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.end-overlay-reveal \{\s*animation: none;/,
    );
  });

  it("the board wiring stays one hook call and one prop", () => {
    expect(BOARD_SOURCE).toContain("const endRevealDelay = useEndRevealDelay(ended, reconnecting);");
    expect(BOARD_SOURCE).toContain("revealDelayMs={endRevealDelay}");
  });
});

describe("endRevealDelayFor (panel round 2)", () => {
  const live = { ended: false, reconnecting: false };
  const over = { ended: true, reconnecting: false };

  it("delays only a live transition from playing to ended", () => {
    expect(endRevealDelayFor(live, over)).toBe(END_REVEAL_DELAY_MS);
    expect(END_REVEAL_DELAY_MS).toBeGreaterThanOrEqual(800);
    expect(END_REVEAL_DELAY_MS).toBeLessThanOrEqual(1000);
  });

  it("is instant on mount/refresh of an ended game, after a reconnect, and when already ended", () => {
    expect(endRevealDelayFor(null, over)).toBe(0);
    expect(endRevealDelayFor({ ended: false, reconnecting: true }, over)).toBe(0);
    expect(endRevealDelayFor(live, { ended: true, reconnecting: true })).toBe(0);
    expect(endRevealDelayFor(over, over)).toBe(0);
    expect(endRevealDelayFor(live, live)).toBe(0);
  });
});
