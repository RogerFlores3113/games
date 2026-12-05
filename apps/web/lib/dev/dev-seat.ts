// Dev builds only: more than one seat in a room from one browser. A room
// page opened as `/room/CODE?seat=2` keeps its seat token (and every key
// stored next to it: name, pending game, solo marks) under `room:CODE@2`
// instead of `room:CODE`, so each `?seat=` tab is its own player with its
// own per-seat view. Only `seatTokenKey` (lib/seat-token.ts) reads this, and
// only behind the dev-mode check, so a production build always uses
// `room:CODE`.

export const DEV_SEAT_PARAM = "seat";

const SEAT_NAME = /^[A-Za-z0-9]{1,12}$/;

/** The seat tab named by a URL search string (`?seat=2` gives "2"), or
 * `null` for the room's main seat. Anything but 1-12 letters or digits is
 * ignored. */
export function devSeatFromSearch(search: string): string | null {
  const seat = new URLSearchParams(search).get(DEV_SEAT_PARAM);
  return seat !== null && SEAT_NAME.test(seat) ? seat : null;
}

/** This page's seat tab, read from its address. */
export function currentDevSeat(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return devSeatFromSearch(window.location.search);
  } catch {
    return null;
  }
}

/** The storage key a seat tab's token lives under. */
export function devSeatKey(code: string, seat: string | null): string {
  return seat === null ? `room:${code}` : `room:${code}@${seat}`;
}

/** The address of seat tab `seat` (the main seat for `null`). */
export function seatTabHref(code: string, seat: string | null): string {
  return seat === null ? `/room/${code}` : `/room/${code}?${DEV_SEAT_PARAM}=${encodeURIComponent(seat)}`;
}

export interface HeldSeat {
  /** `null` is the main seat (no `?seat=`). */
  readonly seat: string | null;
  readonly name: string | null;
}

type KeyedStorage = Pick<Storage, "getItem" | "key" | "length">;

/** Every seat this browser holds a token for in room `code`, the main
 * seat first, then the seat tabs by name. */
export function heldSeats(storage: KeyedStorage, code: string): HeldSeat[] {
  const prefix = `room:${code}`;
  const seats: (string | null)[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key === null || !key.startsWith(prefix)) continue;
    const rest = key.slice(prefix.length);
    if (rest === "") seats.push(null);
    else if (rest.startsWith("@") && SEAT_NAME.test(rest.slice(1))) seats.push(rest.slice(1));
  }
  return seats
    .sort((a, b) => (a === null ? -1 : b === null ? 1 : a.localeCompare(b, undefined, { numeric: true })))
    .map((seat) => ({ seat, name: storage.getItem(`${devSeatKey(code, seat)}:displayName`) }));
}

/** The first numbered seat tab ("2", "3", ...) not already held or open here. */
export function nextSeatTab(held: readonly HeldSeat[], current: string | null): string {
  const taken = new Set([...held.map((h) => h.seat), current]);
  for (let n = 2; ; n++) if (!taken.has(String(n))) return String(n);
}
