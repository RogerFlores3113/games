import { safeGetItem, safeRemoveItem, safeSetItem } from "../safe-storage";
import { seatTokenKey } from "../seat-token";

// Per-room dev choices in this browser: a room "Play solo (dev)" created is
// filled with bots and started on the host's first view, and its bots take
// their own turns until the toolbar says otherwise.

const startKey = (code: string) => `${seatTokenKey(code)}:dev-start`;
const botsKey = (code: string) => `${seatTokenKey(code)}:dev-bots`;
const seatsKey = (code: string) => `${seatTokenKey(code)}:dev-seats`;

/** `seats` is the table size to fill with bots (the game's minimum when
 * left out). */
export function markSoloRoom(code: string, seats?: number): void {
  safeSetItem(startKey(code), "1");
  safeSetItem(botsKey(code), "1");
  if (seats === undefined) safeRemoveItem(seatsKey(code));
  else safeSetItem(seatsKey(code), String(seats));
}

/** True once: the first ask after `markSoloRoom` takes the start. */
export function takeSoloStart(code: string): boolean {
  if (safeGetItem(startKey(code)) !== "1") return false;
  safeRemoveItem(startKey(code));
  return true;
}

/** How many seats "fill with bots" fills to, kept within `limits`. */
export function soloSeats(code: string, limits: { readonly min: number; readonly max: number }): number {
  const wanted = Number(safeGetItem(seatsKey(code)));
  return Number.isInteger(wanted) && wanted > 0 ? Math.min(limits.max, Math.max(limits.min, wanted)) : limits.min;
}

export function readBotsPlay(code: string): boolean {
  return safeGetItem(botsKey(code)) === "1";
}

export function writeBotsPlay(code: string, on: boolean): void {
  safeSetItem(botsKey(code), on ? "1" : "0");
}
