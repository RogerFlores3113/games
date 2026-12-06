"use client";

import { useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { CreateRoomRequestSchema, type GameId } from "@games/schema";
import { Button } from "../Button";
import { markSoloRoom } from "../../lib/dev/dev-solo";
import { readCreateRoomForm } from "../../lib/create-room-form";
import { writePendingConfig, writePendingGame } from "../../lib/pending-room";
import { writeDisplayName } from "../../lib/seat-token";

const SOLO_NAME = "Solo";

export interface PlaySoloButtonProps {
  /** Defaults to Expedition, the first game this button served. */
  gameId?: GameId;
  /** Offer a table size next to the button (e.g. 2-5 for Hanabi). Without
   * it, the room fills to the game's minimum. */
  seatChoices?: readonly number[];
  defaultSeats?: number;
  className?: string;
  selectClassName?: string;
  errorClassName?: string;
}

/** Dev builds only: a room for one player, filled with bots and started as
 * soon as it opens, its bots taking their own turns. The start form's own
 * settings (a Hanabi variant) and typed name come along. `className`
 * styles the button and its error line to sit on the start page's panel. */
export function PlaySoloButton({
  gameId = "expedition",
  seatChoices,
  defaultSeats,
  className,
  selectClassName,
  errorClassName,
}: PlaySoloButtonProps) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [seats, setSeats] = useState(defaultSeats ?? seatChoices?.[0]);

  async function playSolo(event: MouseEvent<HTMLButtonElement>) {
    const form = event.currentTarget.form;
    const fields = form ? readCreateRoomForm(new FormData(form)) : { displayName: undefined, config: null };
    const typed = typeof fields.displayName === "string" ? fields.displayName.trim() : "";
    const parsed = CreateRoomRequestSchema.safeParse({ gameId, displayName: typed || SOLO_NAME, config: fields.config ?? null });
    setStarting(true);
    setFailed(false);
    try {
      if (!parsed.success) throw new Error("bad solo request");
      const request = parsed.data;
      const res = await fetch("/api/room", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request) });
      if (!res.ok) throw new Error(`create failed: ${res.status}`);
      const { code, path } = (await res.json()) as { code: string; path: string };
      writeDisplayName(code, request.displayName);
      writePendingGame(code, request.gameId);
      if (request.config !== null) writePendingConfig(code, request.config);
      markSoloRoom(code, seatChoices === undefined ? undefined : seats);
      router.push(path);
    } catch {
      setFailed(true);
      setStarting(false);
    }
  }

  const button = (
    <Button type="button" variant="ghost" data-testid="play-solo-dev" className={className} disabled={starting} onClick={playSolo}>
      {starting ? "Starting..." : "Play solo (dev)"}
    </Button>
  );
  return (
    <>
      {seatChoices === undefined ? (
        button
      ) : (
        <span className="flex items-center gap-2">
          {button}
          <select
            data-testid="play-solo-seats"
            aria-label="Players at the solo table"
            className={selectClassName}
            value={seats}
            onChange={(e) => setSeats(Number(e.target.value))}
          >
            {seatChoices.map((n) => (
              <option key={n} value={n}>
                {n} players
              </option>
            ))}
          </select>
        </span>
      )}
      {failed && (
        <p role="alert" className={errorClassName}>
          Couldn&apos;t create a solo room. Try again.
        </p>
      )}
    </>
  );
}
