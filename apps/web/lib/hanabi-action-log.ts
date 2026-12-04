import type { Clue } from "@games/rules";
import { liveHistoryEntries } from "./hanabi-live-history";
import type { HistoryEntry } from "./hanabi-visual-logic";
import { SUIT_VISUALS } from "./suit-visuals";

/**
 * Panel round 1 (casual #1, veteran #2): the board's "what just happened"
 * readout. Pure formatting over `game.history`, the per-seat view's
 * public-facts-only turn log (packages/rules/src/hanabi/history.ts): an
 * entry only ever carries an identity that is already public to every seat
 * (a played or discarded card, a clue's value and touched ids). A `draw`
 * entry carries no identity at all and is skipped here, so nothing this
 * module returns can reveal a card the viewer's own view does not already
 * show them.
 */

export type ActionLogTone = "play" | "misplay" | "discard" | "clue";

export interface ActionLogLine {
  /** Stable per-entry key: the entry's index in `history`. */
  key: string;
  text: string;
  tone: ActionLogTone;
}

export interface ActionLogContext {
  labelFor: (seatId: string) => string;
  /** The viewer's own seat — rendered as "You" / "you" rather than a name. */
  youSeatId: string | null;
}

/** How many non-draw moves the turn sign's scrollback shows, newest first. */
export const ACTION_LOG_LIMIT = 3;

/** How long a misplayed card's discard tile stays marked red. */
export const MISPLAY_MARK_MS = 2500;

/** How long a just-lost fuse token stays on screen while it flashes out. */
export const FUSE_LOST_FLASH_MS = 900;

/** "1 card" / "2 cards". */
export function cardCountLabel(count: number): string {
  return count === 1 ? "1 card" : `${count} cards`;
}

/** A clue's value as a player would say it: "Red" for a colour, "3s" for a
 * rank (the clue names every 3 in the hand, hence the plural). */
export function clueValueLabel(clue: Clue): string {
  return clue.type === "color" ? SUIT_VISUALS[clue.value].label : `${clue.value}s`;
}

function actorName(seatId: string, ctx: ActionLogContext): string {
  return seatId === ctx.youSeatId ? "You" : ctx.labelFor(seatId);
}

function targetName(seatId: string, ctx: ActionLogContext): string {
  return seatId === ctx.youSeatId ? "you" : ctx.labelFor(seatId);
}

/** One history entry as a short sentence plus a tone, or null for a draw
 * (never public, never logged). */
export function describeHistoryEntry(
  entry: HistoryEntry,
  index: number,
  ctx: ActionLogContext,
): ActionLogLine | null {
  const key = String(index);
  switch (entry.type) {
    case "play": {
      const card = `${SUIT_VISUALS[entry.suit].label} ${entry.rank}`;
      return entry.success
        ? { key, text: `${actorName(entry.seatId, ctx)} played ${card}`, tone: "play" }
        : { key, text: `${actorName(entry.seatId, ctx)} misplayed ${card}: fuse lost`, tone: "misplay" };
    }
    case "discard":
      return {
        key,
        text: `${actorName(entry.seatId, ctx)} discarded ${SUIT_VISUALS[entry.suit].label} ${entry.rank}`,
        tone: "discard",
      };
    case "clue": {
      const clue = entry.clue as Clue;
      return {
        key,
        text:
          `${actorName(entry.seatId, ctx)} told ${targetName(entry.targetSeatId, ctx)}: ` +
          `${clueValueLabel(clue)} (${cardCountLabel(entry.touchedCardIds.length)})`,
        tone: "clue",
      };
    }
    case "draw":
      return null;
  }
}

/** The newest `limit` non-draw moves, newest first. */
export function recentActionLog(
  history: readonly HistoryEntry[],
  ctx: ActionLogContext,
  limit = ACTION_LOG_LIMIT,
): ActionLogLine[] {
  const lines: ActionLogLine[] = [];
  for (let i = history.length - 1; i >= 0 && lines.length < limit; i -= 1) {
    const entry = history[i];
    if (entry === undefined) continue;
    const line = describeHistoryEntry(entry, i, ctx);
    if (line !== null) lines.push(line);
  }
  return lines;
}

/** Ids of cards misplayed in the entries that are new between two history
 * snapshots (D-29: `prevHistory === null` — first render, refresh,
 * reconnect — yields none, so a refresh never replays the mark). A
 * misplayed card lands in the discard pile, so these ids are discard tiles. */
export function newlyMisplayedCardIds(
  prevHistory: readonly HistoryEntry[] | null,
  nextHistory: readonly HistoryEntry[],
): string[] {
  return liveHistoryEntries(prevHistory, nextHistory)
    .filter((entry) => entry.type === "play" && !entry.success)
    .map((entry) => (entry as Extract<HistoryEntry, { type: "play" }>).cardId);
}

/** Fuse slots (0-based, in TokenColumn's top-to-bottom order) that just
 * emptied when the remaining count dropped from `prev` to `next`. A null
 * `prev` (first render) or a non-drop yields none. */
export function lostFuseSlots(prev: number | null, next: number): number[] {
  if (prev === null || next >= prev) return [];
  const slots: number[] = [];
  for (let i = Math.max(0, next); i < prev; i += 1) slots.push(i);
  return slots;
}

/** Discard pile overflow (veteran #3): when more tiles exist than the
 * compact pile can show, the last visible cell becomes a "+N" badge. Returns
 * how many tiles to render and the badge count (0 = no badge). */
export function discardOverflow(total: number, capacity: number): { visible: number; hidden: number } {
  if (capacity <= 0 || total <= capacity) return { visible: total, hidden: 0 };
  const visible = capacity - 1;
  return { visible, hidden: total - visible };
}
