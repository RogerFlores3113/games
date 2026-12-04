"use client";

import { useEffect, useState } from "react";

/** How long one outage runs before the seat-held banner escalates its copy. */
export const RECONNECT_ESCALATE_AFTER_MS = 15_000;

/** "Try now" stays disabled this long after a press, so repeated presses
 * cannot keep aborting the handshake each one starts. */
export const RETRY_PRESS_COOLDOWN_MS = 2_000;

/** A reconnecting state shorter than this never shows the banner or flips
 * the player's own seat label: a resume "verify" on a healthy socket is
 * answered in one round trip, and flashing "Reconnecting…" for that would
 * read as a fault. Input is still turned off at once (D-06). */
export const RECONNECTING_INDICATOR_DELAY_MS = 400;

/**
 * The reconnect ceiling a socket actually uses. A game that does not opt in
 * (`profileCapMs` undefined, e.g. Expedition) keeps partysocket's own 30s
 * ceiling whatever the environment says. For a game that opts in, the
 * test-only `NEXT_PUBLIC_RECONNECT_CAP_MS` override (a positive integer;
 * anything else is ignored) replaces the profile's value, the same D-15
 * pattern the heartbeat overrides use: the e2e suite sets it high so a spec
 * can prove that only the visibility handler reseated a tab.
 */
export function resolveReconnectCapMs(profileCapMs: number | undefined, override: string | undefined): number | undefined {
  if (profileCapMs === undefined) return undefined;
  if (override === undefined || !/^\d+$/.test(override.trim())) return profileCapMs;
  const parsed = Number(override.trim());
  return parsed > 0 ? parsed : profileCapMs;
}

export interface ReconnectingBannerCopy {
  title: string;
  /** `null` renders the original single-line banner. */
  detail: string | null;
}

/**
 * The banner's words. Without `seatHeld` it is the original single
 * "Reconnecting…" line (Expedition, the shared lobby). With it (Hanabi in
 * play, where the server never releases or auto-passes an in-progress
 * seat, so the promise is true) a second line says the seat is held, and
 * after `RECONNECT_ESCALATE_AFTER_MS` the copy admits it is taking a while.
 */
export function reconnectingBannerCopy(input: { seatHeld: boolean; escalated: boolean }): ReconnectingBannerCopy {
  if (!input.seatHeld) {
    return { title: "Reconnecting…", detail: null };
  }
  if (!input.escalated) {
    return { title: "Reconnecting…", detail: "Your seat is held." };
  }
  return { title: "Still reconnecting…", detail: "Your seat is held. Check your connection." };
}

/**
 * True once `flag` has stayed true for `delayMs`; false again the moment it
 * drops. Drives what the player SEES of a reconnect (banner, own seat
 * label), never whether input is enabled.
 */
export function useDelayedFlag(flag: boolean, delayMs: number): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!flag) {
      setShown(false);
      return;
    }
    const timer = setTimeout(() => setShown(true), delayMs);
    return () => clearTimeout(timer);
  }, [flag, delayMs]);
  return flag && shown;
}
