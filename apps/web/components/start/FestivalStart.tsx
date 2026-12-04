"use client";

import Link from "next/link";
import { festiveFont } from "../fonts";
import type { StartScreenProps } from "./start-screen";
import { useCreateRoom } from "./use-create-room";

/**
 * Hanabi's create-room screen: the same pixel-art fireworks night as its
 * home tile, the game's name in the festival lettering, and the form on a
 * dark panel, so the page leads straight into the dark lobby and table
 * instead of the light panel on a daylight board-game photo that
 * `ClassicStart` shows. Same native-post-plus-fetch form as every start
 * page (D-17). The art is project-made (PixelLab, see
 * public/backgrounds/CREDITS.md), so there is no photo credit to show.
 */
export function FestivalStart({ gameId, name, initialError, children }: StartScreenProps) {
  const { submitting, error, onSubmit } = useCreateRoom(initialError);

  return (
    <main className={`${festiveFont.variable} festival-backdrop relative flex min-h-screen flex-col`}>
      <nav className="px-[length:var(--space-md)] pt-[length:var(--space-md)] sm:px-[length:var(--space-xl)] sm:pt-[length:var(--space-lg)]">
        <Link href="/" className="festival-back">
          ← All games
        </Link>
      </nav>

      <div className="flex flex-1 items-center justify-center px-[length:var(--space-md)] py-[length:var(--space-xl)]">
        <div className="flex w-full max-w-[420px] flex-col gap-[length:var(--space-lg)]">
          <header className="flex flex-col items-center gap-[length:var(--space-xs)] text-center">
            <p className="festival-kicker">Co-op card game · 2–5 players</p>
            <h1 className="festival-title">{name}</h1>
            <p className="festival-lede">Put on a fireworks show together, holding a hand only your friends can see.</p>
          </header>

          <form
            method="post"
            action="/api/room"
            onSubmit={onSubmit}
            className="festival-panel flex flex-col gap-[length:var(--space-md)]"
          >
            <input type="hidden" name="gameId" value={gameId} />
            <div className="flex flex-col gap-[length:var(--space-sm)]">
              <label htmlFor="displayName" className="festival-label">
                Your name
              </label>
              <input
                id="displayName"
                name="displayName"
                type="text"
                required
                maxLength={24}
                defaultValue=""
                autoComplete="nickname"
                className="festival-input"
              />
              {error && (
                <p role="alert" className="festival-error">
                  {error}
                </p>
              )}
            </div>

            {children}

            <button type="submit" className="festival-button" disabled={submitting}>
              {submitting ? "Creating..." : "Create room"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
