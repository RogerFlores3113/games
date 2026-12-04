import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReconnectingBanner } from "../components/ReconnectingBanner";
import { CONNECTION_PROFILES } from "../components/game-ui";
import { reconnectingBannerCopy, resolveReconnectCapMs } from "./reconnecting-banner";

// The banner's markup before the opt-in props existed. Expedition and the
// shared lobby render it with no props and must get exactly this.
const ORIGINAL_MARKUP =
  '<div role="status" data-testid="reconnecting-banner" class="fixed left-1/2 top-[length:var(--space-sm)] z-40 flex w-full max-w-md -translate-x-1/2 items-center gap-[length:var(--space-xs)] rounded-md border p-[length:var(--space-md)] shadow-lg" style="background-color:var(--color-surface);border-color:var(--color-border)"><span aria-hidden="true" class="inline-block h-2 w-2 rounded-full" style="background-color:var(--color-status-disconnected)"></span><span class="text-[length:var(--text-label)] font-semibold" style="color:var(--color-text);line-height:var(--text-label--line-height)">Reconnecting…</span></div>';

describe("reconnectingBannerCopy", () => {
  it("without seatHeld it is the original single line, escalated or not", () => {
    expect(reconnectingBannerCopy({ seatHeld: false, escalated: false })).toEqual({
      title: "Reconnecting…",
      detail: null,
    });
    expect(reconnectingBannerCopy({ seatHeld: false, escalated: true })).toEqual({
      title: "Reconnecting…",
      detail: null,
    });
  });

  it("with seatHeld it says the seat is held, then admits it is taking a while", () => {
    expect(reconnectingBannerCopy({ seatHeld: true, escalated: false })).toEqual({
      title: "Reconnecting…",
      detail: "Your seat is held.",
    });
    expect(reconnectingBannerCopy({ seatHeld: true, escalated: true })).toEqual({
      title: "Still reconnecting…",
      detail: "Your seat is held. Check your connection.",
    });
  });
});

describe("ReconnectingBanner", () => {
  it("with no props (Expedition, shared lobby) renders byte-identically to before", () => {
    expect(renderToStaticMarkup(createElement(ReconnectingBanner))).toBe(ORIGINAL_MARKUP);
  });

  it("Hanabi's opt-in: a Try now button and the seat-held line, keeping the same testid and status role", () => {
    const markup = renderToStaticMarkup(createElement(ReconnectingBanner, { onRetry: () => {}, seatHeld: true }));
    expect(markup).toContain('data-testid="reconnecting-banner"');
    expect(markup).toContain('role="status"');
    expect(markup).toContain('data-testid="reconnect-now-button"');
    expect(markup).toContain(">Try now</button>");
    expect(markup).toContain("Your seat is held.");
    expect(markup).not.toContain('disabled=""');
  });

  it("Hanabi's seat-held banner is one compact line with a touch-sized Try now", () => {
    const markup = renderToStaticMarkup(createElement(ReconnectingBanner, { onRetry: () => {}, seatHeld: true }));
    expect(markup).toContain('data-compact="true"');
    expect(markup).toContain("whitespace-nowrap");
    expect(markup).not.toContain("p-[length:var(--space-md)]");
    expect(markup).toMatch(/data-testid="reconnect-now-button"[^>]*min-width:var\(--size-touch-min\)/);
  });

  it("no button without onRetry", () => {
    const markup = renderToStaticMarkup(createElement(ReconnectingBanner, { seatHeld: true }));
    expect(markup).not.toContain("<button");
  });
});

describe("resolveReconnectCapMs", () => {
  it("a game that does not opt in keeps partysocket's ceiling, override or not", () => {
    expect(resolveReconnectCapMs(undefined, undefined)).toBeUndefined();
    expect(resolveReconnectCapMs(undefined, "600000")).toBeUndefined();
  });

  it("an opted-in game uses its profile value unless a valid positive override is set", () => {
    expect(resolveReconnectCapMs(8000, undefined)).toBe(8000);
    expect(resolveReconnectCapMs(8000, "600000")).toBe(600000);
    expect(resolveReconnectCapMs(8000, " 1500 ")).toBe(1500);
    for (const bad of ["", "0", "-5", "abc", "1.5"]) {
      expect(resolveReconnectCapMs(8000, bad)).toBe(8000);
    }
  });
});

describe("connection profiles", () => {
  it("only Hanabi opts in: Expedition keeps partysocket's defaults", () => {
    expect(CONNECTION_PROFILES.expedition).toBeUndefined();
    expect(CONNECTION_PROFILES.hanabi?.verifyOnResume).toBe(true);
    expect(CONNECTION_PROFILES.hanabi?.reconnectCapMs).toBeGreaterThanOrEqual(1000);
    expect(CONNECTION_PROFILES.hanabi?.reconnectCapMs).toBeLessThan(30000);
  });

  it("room-socket keeps D-06 (nothing queued) and the 30s default ceiling for games that do not opt in", () => {
    const source = readFileSync(fileURLToPath(new URL("./room-socket.ts", import.meta.url)), "utf-8");
    expect(source).toContain("maxEnqueuedMessages: 0,");
    expect(source).toContain("maxReconnectionDelay: 30000,");
  });
});
