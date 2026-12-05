"use client";

import type { RoomView } from "@games/schema";
import { currentDevSeat, devSeatKey, heldSeats, nextSeatTab, seatTabHref, type HeldSeat } from "../../lib/dev/dev-seat";
import { safeSetItem } from "../../lib/safe-storage";
import { devButtonClass, devControlClass } from "./DevShortcutControls";

function readHeld(code: string): HeldSeat[] {
  try {
    return heldSeats(window.localStorage, code);
  } catch {
    return [];
  }
}

const tabLabel = (held: HeldSeat) => `${held.seat === null ? "Main" : `Tab ${held.seat}`}${held.name ? `: ${held.name}` : ""}`;

/** Seat tabs: every seat this browser holds in the room, one per
 * `?seat=` address (lib/dev/dev-seat.ts). Picking one moves this tab to
 * that seat; "New seat tab" opens a tab that joins the lobby as one more
 * player, so one browser can play every seat by hand. */
export function DevSeatTabs({ view, compact = false }: { view: RoomView; compact?: boolean }) {
  const current = currentDevSeat();
  const held = readHeld(view.code);
  if (!held.some((h) => h.seat === current)) held.unshift({ seat: current, name: null });
  const canAdd = view.status === "lobby" && view.seats.length < view.limits.max;
  const sizing = compact ? "px-1 py-0.5 text-[11px]" : "";

  function openNewTab() {
    const seat = nextSeatTab(held, current);
    // The new tab finds a name for itself and joins straight away.
    safeSetItem(`${devSeatKey(view.code, seat)}:displayName`, `Player ${seat}`);
    window.open(seatTabHref(view.code, seat), "_blank");
  }

  return (
    <>
      {held.length > 1 && (
        <select
          data-testid={compact ? "dev-toolbar-seat-tab" : "dev-seat-tab"}
          aria-label="Play as (seat tab)"
          title="Play as another seat this browser holds"
          className={`${devControlClass} ${sizing} ${compact ? "max-w-[9rem]" : ""}`}
          value={current ?? ""}
          onChange={(e) => window.location.assign(seatTabHref(view.code, e.target.value === "" ? null : e.target.value))}
        >
          {held.map((h) => (
            <option key={h.seat ?? ""} value={h.seat ?? ""}>
              {tabLabel(h)}
            </option>
          ))}
        </select>
      )}
      {canAdd && (
        <button
          type="button"
          data-testid={compact ? "dev-toolbar-new-seat-tab" : "dev-new-seat-tab"}
          title="Open a tab that joins this lobby as another player"
          className={`${devButtonClass} ${sizing}`}
          onClick={openNewTab}
        >
          New seat tab
        </button>
      )}
    </>
  );
}
