"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { HanabiView } from "@games/rules";
import { isStackComplete, maxScoreFor, variantConfig } from "@games/rules";
import { bandForView } from "../../lib/hanabi-board-logic";
import { endVerdictFor } from "../../lib/hanabi-end-verdict";
import { BOARD_LAYER } from "../../lib/hanabi-layers";
import { SUIT_VISUALS } from "../../lib/suit-visuals";
import { END_REASON_COPY, endReasonForView } from "../../lib/hanabi-visual-logic";
import { SuitGlyph } from "./SuitGlyph";
import { prefersReducedMotion } from "./flip-dom";

export interface EndOverlayProps {
  game: HanabiView;
  /** Owner request (2026-09-18): only the host sees "Back to lobby". Hiding
   * it is a UX nicety, not the security boundary — the worker independently
   * refuses `restart_lobby` from a non-host with `not_host`. */
  isHost?: boolean;
  /** Absent for a non-host render. */
  onRestartLobby?: () => void;
  /** The host's display name, for the non-host "waiting for {host}" line.
   * Falls back to "the host" when absent. */
  hostLabel?: string;
  /** Panel round 2: on a LIVE end the board passes `END_REVEAL_DELAY_MS`
   * (`useEndRevealDelay`) so the last move lands before the screen covers
   * it. The overlay mounts at once (testids present) but stays transparent
   * and click-through until then, and then fades in (`.end-overlay-reveal`).
   * 0 or absent, or prefers-reduced-motion: shown at once, no fade. */
  revealDelayMs?: number;
}

/**
 * D-20/D-21: end-of-game modal over the still-visible board.
 *
 * 2026-12 polish pass:
 * - The final score is the headline (40px, "21 / 25"), with a one-line
 *   verdict under it built from the engine's band (`endVerdictFor`), then
 *   the end reason and every stack.
 * - Nothing is autofocused that navigates. The old screen focused the gold
 *   "New game" link, a link to "/", so a reflex Enter took a friend out of
 *   the room. Focus now lands on the heading.
 * - Host only, owner request (2026-09-18): "Back to lobby" restarts the SAME
 *   room for everyone, and it is now the primary action. A non-host sees a
 *   "Waiting for {host} to start another game" status instead, because the
 *   host's restart brings everyone back to the lobby on its own. Leaving the
 *   room (a link to "/", testid kept as `new-game-link`) is a quiet
 *   secondary action for both.
 * - The overlay carries `BOARD_LAYER.overlay`, so the settings gear, the
 *   photo credit and the card tiles no longer paint over its scrim.
 */
export function EndOverlay({ game, isHost = false, onRestartLobby, hostLabel, revealDelayMs = 0 }: EndOverlayProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const reason = endReasonForView(game);
  const maxScore = maxScoreFor(variantConfig(game.variant));
  const verdict = endVerdictFor(bandForView(game));
  const canRestart = isHost && onRestartLobby !== undefined;

  // Panel round 2: decided once at mount; a later prop change never hides
  // a screen that is already showing.
  const [delayed] = useState(() => revealDelayMs > 0);
  const [revealed, setRevealed] = useState(() => revealDelayMs <= 0);

  useEffect(() => {
    if (revealed) return;
    if (prefersReducedMotion()) {
      setRevealed(true);
      return;
    }
    const timer = setTimeout(() => setRevealed(true), revealDelayMs);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Focus moves to the heading only once the screen is actually shown.
  useEffect(() => {
    if (revealed) headingRef.current?.focus();
  }, [revealed]);

  return (
    <div
      data-testid="end-overlay"
      data-revealed={revealed ? "true" : "false"}
      aria-hidden={revealed ? undefined : true}
      className={
        "fixed inset-0 flex items-center justify-center p-[length:var(--space-md)]" +
        (revealed && delayed ? " end-overlay-reveal" : "")
      }
      style={{
        background: "rgba(11, 15, 26, 0.7)",
        zIndex: BOARD_LAYER.overlay,
        ...(revealed ? {} : { opacity: 0, pointerEvents: "none" as const }),
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-over-heading"
        className="mx-auto flex w-full max-w-md flex-col items-center gap-4 rounded-lg border-2 p-[length:var(--space-lg)] text-center"
        style={{ backgroundColor: "var(--color-surface)", borderColor: "var(--color-border)" }}
      >
        <h2
          ref={headingRef}
          tabIndex={-1}
          id="game-over-heading"
          data-testid="game-over-heading"
          className="text-[length:var(--text-label)] font-semibold uppercase tracking-[0.18em] outline-none"
          style={{ color: "var(--color-text-muted)", lineHeight: "var(--text-label--line-height)" }}
        >
          Game over
        </h2>

        <p
          data-testid="final-score"
          className="font-semibold tabular-nums"
          style={{ color: "var(--color-text)", fontSize: "var(--text-display)", lineHeight: "var(--text-display--line-height)" }}
        >
          <span className="sr-only">Final score: </span>
          {game.score}
          <span style={{ color: "var(--color-text-muted)", fontSize: "var(--text-heading)" }}>{` / ${maxScore}`}</span>
        </p>

        <p
          data-testid="final-verdict"
          className="text-[length:var(--text-body)] font-semibold"
          style={{ color: "var(--color-card-glow)", lineHeight: "var(--text-body--line-height)", marginTop: -8 }}
        >
          {verdict}
        </p>

        {reason !== null && (
          <p
            data-testid="end-reason"
            className="text-[length:var(--text-label)]"
            style={{ color: "var(--color-text-muted)", lineHeight: "var(--text-label--line-height)" }}
          >
            {END_REASON_COPY[reason]}
          </p>
        )}

        <ul data-testid="end-stacks" className="flex flex-wrap justify-center gap-[length:var(--space-sm)]">
          {game.stacks.map((stack) => {
            const complete = isStackComplete(stack);
            const playedCount = stack.playedRanks.length;
            return (
              <li
                key={stack.suit}
                data-testid="end-stack"
                data-played-count={playedCount}
                data-complete={String(complete)}
                className="flex flex-col items-center justify-center gap-[length:var(--space-xs)] rounded-md"
                style={{
                  width: "48px",
                  height: "64px",
                  backgroundColor: "var(--color-surface)",
                  border: complete ? "2px solid var(--color-card-glow)" : "1px solid var(--color-border)",
                  boxShadow: complete
                    ? "0 0 16px 0 rgba(255, 217, 138, 0.65), 0 0 4px 0 rgba(255, 217, 138, 0.9)"
                    : "none",
                }}
              >
                <SuitGlyph suit={stack.suit} size={18} title={SUIT_VISUALS[stack.suit].label} />
                <span
                  className="text-[length:var(--text-label)] font-semibold"
                  style={{ color: "var(--color-text)", lineHeight: "var(--text-label--line-height)" }}
                >
                  {playedCount > 0 ? playedCount : "—"}
                </span>
              </li>
            );
          })}
        </ul>

        {!isHost && (
          <p
            data-testid="end-waiting-for-host"
            role="status"
            className="text-[length:var(--text-label)]"
            style={{ color: "var(--color-text)", lineHeight: "var(--text-label--line-height)" }}
          >
            {`Waiting for ${hostLabel ?? "the host"} to start another game…`}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-[length:var(--space-sm)]">
          {canRestart && (
            <button
              type="button"
              data-testid="restart-lobby-button"
              onClick={onRestartLobby}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md px-4 text-[length:var(--text-label)] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-bg)] hover:brightness-95"
              style={{ minHeight: "var(--size-touch-min)", minWidth: "var(--size-touch-min)" }}
            >
              Back to lobby
            </button>
          )}

          <Link
            href="/"
            data-testid="new-game-link"
            className="inline-flex items-center justify-center gap-2 rounded-md border px-4 text-[length:var(--text-label)] font-semibold transition-colors hover:bg-[var(--color-bg)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            style={{
              minHeight: "var(--size-touch-min)",
              minWidth: "var(--size-touch-min)",
              borderColor: "var(--color-border)",
              color: "var(--color-text-muted)",
            }}
          >
            Leave room
          </Link>
        </div>
      </div>
    </div>
  );
}
