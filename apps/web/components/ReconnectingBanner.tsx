"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "./Button";
import { reconnectingBannerCopy, RECONNECT_ESCALATE_AFTER_MS, RETRY_PRESS_COOLDOWN_MS } from "../lib/reconnecting-banner";

export interface ReconnectingBannerProps {
  /** Opt-in (Hanabi's board): renders a "Try now" button that redials at
   * once instead of waiting out the backoff. Unset renders no button. */
  onRetry?: () => void;
  /** Opt-in (Hanabi's board, where an in-progress seat is never released
   * or auto-passed): adds a line telling the player their seat is held, and
   * after `RECONNECT_ESCALATE_AFTER_MS` switches to "Still reconnecting…"
   * with a hint to check their connection. Unset keeps the original single
   * "Reconnecting…" line. */
  seatHeld?: boolean;
}

/**
 * D-05: renders while the VIEWER's own socket is degraded (non-terminal
 * close, half-open pong timeout, zombie-sweep close) but a view has already
 * been received — the last known board stays on screen with this banner
 * above it rather than dropping to the full-screen "Connecting…" page.
 *
 * Trap (UI-SPEC Component Notes): do not conflate this with a per-seat
 * "Disconnected" label. This banner answers "is MY connection to the server
 * currently degraded?" — the per-seat status on `HanabiBoard` answers "is
 * THIS named player currently reachable by the server?" They are different
 * signals rendered in different places; never merge them into one.
 *
 * No accent, no destructive color, no animation (Phase 6 restyled this to a
 * fixed top overlay so it never pushes the three bands down). With no props
 * (Expedition, the shared lobby) it renders exactly as before; the opt-in
 * props only add text and one ghost button, still static.
 */
export function ReconnectingBanner({ onRetry, seatHeld = false }: ReconnectingBannerProps) {
  const [escalated, setEscalated] = useState(false);
  const [retryCoolingDown, setRetryCoolingDown] = useState(false);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!seatHeld) return;
    // Mounted only while reconnecting, so this times one outage.
    const timer = setTimeout(() => setEscalated(true), RECONNECT_ESCALATE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [seatHeld]);

  useEffect(
    () => () => {
      if (cooldownTimerRef.current !== null) clearTimeout(cooldownTimerRef.current);
    },
    [],
  );

  const copy = reconnectingBannerCopy({ seatHeld, escalated });

  function handleRetry(retry: () => void): void {
    // A short cooldown so a burst of presses can't tear down each fresh
    // handshake before it has a chance to finish.
    setRetryCoolingDown(true);
    if (cooldownTimerRef.current !== null) clearTimeout(cooldownTimerRef.current);
    cooldownTimerRef.current = setTimeout(() => {
      cooldownTimerRef.current = null;
      setRetryCoolingDown(false);
    }, RETRY_PRESS_COOLDOWN_MS);
    retry();
  }

  if (seatHeld && copy.detail !== null) {
    // Panel r2: Hanabi's seat-held banner is one compact line (about 30px
    // tall instead of about 76px), so it covers as little of the teammates'
    // band as possible while the player waits. The "Try now" button is
    // text-label high; a transparent extender keeps its touch target at
    // least 44px (the fix(06.2-10) pattern, inside the button).
    return (
      <div
        role="status"
        data-testid="reconnecting-banner"
        data-compact="true"
        className="fixed left-1/2 top-[length:var(--space-xs)] z-40 flex -translate-x-1/2 items-center gap-[length:var(--space-sm)] whitespace-nowrap rounded-md border px-[length:var(--space-sm)] py-[length:var(--space-xs)] shadow-lg"
        style={{ backgroundColor: "var(--color-surface)", borderColor: "var(--color-border)" }}
      >
        <span
          aria-hidden="true"
          className="inline-block h-2 w-2 flex-none rounded-full"
          style={{ backgroundColor: "var(--color-status-disconnected)" }}
        />
        <span
          data-testid="reconnecting-banner-title"
          className="text-[length:var(--text-label)] font-semibold"
          style={{ color: "var(--color-text)", lineHeight: "var(--text-label--line-height)" }}
        >
          {copy.title}
        </span>
        <span
          data-testid="reconnecting-banner-detail"
          className="text-[length:var(--text-label)]"
          style={{ color: "var(--color-text-muted)", lineHeight: "var(--text-label--line-height)" }}
        >
          {copy.detail}
        </span>
        {onRetry !== undefined && (
          <button
            type="button"
            data-testid="reconnect-now-button"
            disabled={retryCoolingDown}
            onClick={() => handleRetry(onRetry)}
            className="relative flex-none rounded border border-[var(--color-border)] bg-transparent px-[length:var(--space-sm)] text-[length:var(--text-label)] font-semibold text-[var(--color-text)] transition-colors hover:bg-[var(--color-bg)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] disabled:cursor-not-allowed disabled:text-[var(--color-text-muted)]"
            style={{ lineHeight: "var(--text-label--line-height)", minWidth: "var(--size-touch-min)" }}
          >
            <span aria-hidden="true" className="absolute" style={{ inset: "-12px -4px" }} />
            {retryCoolingDown ? "Trying…" : "Try now"}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      role="status"
      data-testid="reconnecting-banner"
      className="fixed left-1/2 top-[length:var(--space-sm)] z-40 flex w-full max-w-md -translate-x-1/2 items-center gap-[length:var(--space-xs)] rounded-md border p-[length:var(--space-md)] shadow-lg"
      style={{ backgroundColor: "var(--color-surface)", borderColor: "var(--color-border)" }}
    >
      <span
        aria-hidden="true"
        className="inline-block h-2 w-2 rounded-full"
        style={{ backgroundColor: "var(--color-status-disconnected)" }}
      />
      {copy.detail === null ? (
        <span
          className="text-[length:var(--text-label)] font-semibold"
          style={{ color: "var(--color-text)", lineHeight: "var(--text-label--line-height)" }}
        >
          {copy.title}
        </span>
      ) : (
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            data-testid="reconnecting-banner-title"
            className="text-[length:var(--text-label)] font-semibold"
            style={{ color: "var(--color-text)", lineHeight: "var(--text-label--line-height)" }}
          >
            {copy.title}
          </span>
          <span
            data-testid="reconnecting-banner-detail"
            className="text-[length:var(--text-label)]"
            style={{ color: "var(--color-text-muted)", lineHeight: "var(--text-label--line-height)" }}
          >
            {copy.detail}
          </span>
        </span>
      )}
      {onRetry !== undefined && (
        <Button
          variant="ghost"
          data-testid="reconnect-now-button"
          className="ml-auto flex-none"
          disabled={retryCoolingDown}
          onClick={() => handleRetry(onRetry)}
        >
          {retryCoolingDown ? "Trying…" : "Try now"}
        </Button>
      )}
    </div>
  );
}
