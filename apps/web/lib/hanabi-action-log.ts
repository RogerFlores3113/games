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
  /** The viewer's own hand, as card ids in slot order (`game.yourHand`).
   * A clue to the viewer then names the slots it touched ("slots 2 and
   * 4"): ids and positions only, both already in the viewer's own view, so
   * this reveals no identity. Absent (or a spectator), clues give a count. */
  yourHandIds?: readonly string[];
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

/** "slot 3" / "slots 2 and 4" / "slots 1, 2 and 5" (1-based slots, in
 * the order given). */
export function slotListLabel(slots: readonly number[]): string {
  if (slots.length === 1) return `slot ${slots[0]}`;
  const head = slots.slice(0, -1).join(", ");
  return `slots ${head} and ${slots[slots.length - 1]}`;
}

/** The viewer's 1-based slots, left to right, holding `touchedCardIds`, or
 * null when any touched card is no longer in the hand (played, discarded)
 * or the hand is unknown, so a stale position is never shown. */
export function touchedSlotsInHand(
  touchedCardIds: readonly string[],
  yourHandIds: readonly string[] | undefined,
): number[] | null {
  if (yourHandIds === undefined || touchedCardIds.length === 0) return null;
  const slots: number[] = [];
  for (const id of touchedCardIds) {
    const index = yourHandIds.indexOf(id);
    if (index < 0) return null;
    slots.push(index + 1);
  }
  return slots.sort((a, b) => a - b);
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
      // Panel round 2 (casual #3, veteran #3): a clue to the viewer names
      // which of their cards it touched, by slot, since with keep-hints off
      // the slot marks clear when the next player acts. Others' clues keep
      // the count. Comma phrasing keeps the clue value early so a 2-line
      // clamp in the turn sign never cuts it off.
      const clue = entry.clue as Clue;
      const slots =
        entry.targetSeatId === ctx.youSeatId ? touchedSlotsInHand(entry.touchedCardIds, ctx.yourHandIds) : null;
      const touched = slots !== null ? slotListLabel(slots) : cardCountLabel(entry.touchedCardIds.length);
      return {
        key,
        text: `${actorName(entry.seatId, ctx)} told ${targetName(entry.targetSeatId, ctx)}: ${clueValueLabel(clue)}, ${touched}`,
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

/** Ids of every card misplayed so far, from the public history: a misplay
 * is a failed play, and the engine discards the card. Unlike
 * `newlyMisplayedCardIds` this is the whole game, so the discard pile can
 * mark a misplayed tile permanently (veteran #4); replay-safe, since it is
 * derived from state, not from a transition. */
export function misplayedCardIds(history: readonly HistoryEntry[]): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const entry of history) {
    if (entry.type === "play" && !entry.success) ids.add(entry.cardId);
  }
  return ids;
}

/** Discard pile overflow (veteran #3): when more tiles exist than the
 * compact pile can show, one cell becomes a "+N earlier" badge and the
 * strip shows the NEWEST tiles. (Panel round 2: it used to show the oldest,
 * so from the overflow on every new discard or misplay landed behind the
 * badge.) Returns the index the visible run starts at in the shared order,
 * how many tiles to render, and the badge count (0 = no badge). The shared
 * order itself is untouched; the badge opens the full pile. */
export function discardOverflow(
  total: number,
  capacity: number,
): { start: number; visible: number; hidden: number } {
  if (capacity <= 0 || total <= capacity) return { start: 0, visible: total, hidden: 0 };
  const visible = capacity - 1;
  const hidden = total - visible;
  return { start: hidden, visible, hidden };
}
