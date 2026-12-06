"use client";

import { createContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Clue, Rank, Suit } from "@games/rules";
import { cardCountLabel, clueValueLabel } from "../../lib/hanabi-action-log";
import { SUIT_VISUALS } from "../../lib/suit-visuals";

/**
 * Panel round 1 (casual #3.4, veteran other #2): the clue touch preview.
 * While a popover choice is hovered or focused, every card in that
 * teammate's hand the clue would touch gets a dashed outline in the clue's
 * colour (TeammateCard reads this). `HanabiBoard` owns the one value; a
 * board without a provider (render tests) simply shows no preview.
 */
export interface CluePreview {
  cardIds: ReadonlySet<string>;
  /** A CSS colour (a `var(--color-*)` token) for the outline. */
  color: string;
}

export interface CluePreviewApi {
  preview: CluePreview | null;
  setPreview: (preview: CluePreview | null) => void;
}

export const CluePreviewContext = createContext<CluePreviewApi | null>(null);

export interface CluePopoverProps {
  suit: Suit;
  rank: Rank;
  colorDisabled: boolean;
  rankDisabled: boolean;
  /**
   * Owner gap closure (2026-09-18, UAT gap 2): whether this tile offers any
   * colour control at all. `false` means no colour element renders — not
   * even a disabled one — which is the Black tile's case: Black is never a
   * nameable colour clue and no colour clue ever touches a Black tile
   * ("you cannot hint at the color black"), so its popover is number-only.
   * When `true`, `colorRow` (below) picks single-button vs row mode.
   */
  colorOffered: boolean;
  /**
   * D-05/D-07: only meaningful when `colorOffered` is true. `null` renders
   * a single colour button for `suit` (every tile whose own suit IS itself
   * a nameable colour — every non-rainbow, non-black tile). A non-null
   * array renders a compact row of that many colour entries instead — used
   * for a tile whose own suit is not itself nameable but IS touched by
   * several nameable colours: the rainbow tile case, in `cluableColors`
   * order. In both Rainbow and Black this row has the 5 nameable colours
   * (red/yellow/green/blue/white) — Black itself is never a row entry,
   * since Black is never nameable (owner gap closure, 2026-09-18).
   */
  colorRow: readonly Suit[] | null;
  onGiveColor: (value: Suit) => void;
  onGiveRank: () => void;
  /** Panel round 1: how many of the target's cards a clue would touch,
   * shown on each choice ("Red (2 cards)", "3s (1 card)"). Omitted means
   * no count is shown (pre-existing callers). */
  touchCountFor?: (clue: Clue) => number;
  /** The teammate's display name, used in each choice's tooltip. */
  targetLabel?: string;
  /** Fired with a choice's clue while it is hovered/focused, and with
   * null when it no longer is (and when the popover closes). */
  onPreview?: (clue: Clue | null) => void;
}

function ChoiceLabel({ label, count, compact }: { label: string; count: number | null; compact: boolean }): ReactNode {
  return (
    <>
      <span data-clue-label="">{label}</span>
      {count !== null && (
        <span data-testid="clue-touch-count" className="font-normal">
          {compact ? ` (${count})` : ` (${cardCountLabel(count)})`}
        </span>
      )}
    </>
  );
}

function choiceTitle(clue: Clue, targetLabel: string | undefined, count: number | null): string {
  const who = targetLabel ?? "them";
  const touched = count === null ? "" : ` (touches ${cardCountLabel(count)})`;
  return `Tell ${who} which of their cards are ${clueValueLabel(clue)}${touched}`;
}

type Align = "center" | "start" | "end";

/**
 * UAT gap 16 (second owner review): replaces the deleted `CluePicker`'s
 * target+value+give-clue-button flow. Anchored to the opponent tile that was
 * clicked to open it (rendered by the caller as an absolutely-positioned
 * sibling of that tile's own button, inside a shared `position: relative`
 * wrapper — see TeammateCard.tsx), this popover offers the clues this
 * specific card's own identity supports.
 *
 * Three rendering shapes for the colour slot (D-05/D-06/D-07/D-08, owner
 * gap closure 2026-09-18):
 * - **No colour control** (`colorOffered === false`): the Black tile. No
 *   colour clue ever touches Black, so neither `tile-clue-color` nor
 *   `clue-color-row` renders — only the bold number button.
 * - **Single-button mode** (`colorOffered === true`, `colorRow === null`):
 *   the card's own suit is itself a nameable colour (every non-rainbow,
 *   non-black tile). Renders one colour button labelled/coloured for
 *   `suit`.
 * - **Row mode** (`colorOffered === true`, `colorRow` is an array): the
 *   card's own suit is not itself nameable but is touched by several
 *   nameable colours — the rainbow tile, in both Rainbow and Black (5
 *   entries: red/yellow/green/blue/white). Renders a compact row of one
 *   button per nameable colour, each in that colour's own `--color-suit-*`
 *   hue, so every legal colour clue that touches a rainbow tile stays
 *   reachable from the UI. Every entry shares one disabled gate with the
 *   rank button (D-07) — never individually disabled, never any
 *   disabled-reason text. "Rainbow" and "black" are never clickable
 *   options, in any variant.
 *
 * The bold NUMBER button stays below, unchanged, in every shape.
 *
 * Panel round 1 (casual #3.4): each choice now says what it does and how
 * many cards it touches — "Red (2 cards)", "3s (1 card)", or "Red (2)" in
 * the compact rainbow row — with a tooltip naming the teammate, and
 * reports hover/focus through `onPreview` for the touch preview. The
 * accessible names ("Give a Red clue") are unchanged; the clue's raw value
 * rides on `data-clue-value` for tests. Still no disabled-reason text
 * (UAT gap 15).
 *
 * Row mode only: a `useLayoutEffect` measures the popover's own rendered
 * position against the viewport and flips its horizontal anchor (center ->
 * start/end) so the wider row never clips outside the viewport near a hand
 * edge (UI-SPEC Layout, mandatory anchor clamping). Single-button mode never
 * measures anything and keeps its original centered anchor — it never came
 * close to an edge at its old 64px minWidth.
 *
 * `onClick` here does not stop propagation — the caller's outside-click
 * listener specifically allows clicks inside this popover (matched via the
 * shared wrapper's `data-clue-tile` attribute) rather than needing this
 * component to intercept bubbling itself.
 */
export function CluePopover({
  suit,
  rank,
  colorDisabled,
  rankDisabled,
  colorOffered,
  colorRow,
  onGiveColor,
  onGiveRank,
  touchCountFor,
  targetLabel,
  onPreview,
}: CluePopoverProps) {
  const suitVisual = SUIT_VISUALS[suit];
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [align, setAlign] = useState<Align>("center");

  // Closing the popover (send, Escape, outside click, another tile) must
  // also end any preview it started — the choice under the pointer never
  // gets a mouseleave once it is unmounted.
  const onPreviewRef = useRef(onPreview);
  onPreviewRef.current = onPreview;
  useEffect(() => () => onPreviewRef.current?.(null), []);

  const countFor = (clue: Clue): number | null => (touchCountFor ? touchCountFor(clue) : null);
  const previewHandlers = (clue: Clue) =>
    onPreview
      ? {
          onMouseEnter: () => onPreview(clue),
          onFocus: () => onPreview(clue),
          onMouseLeave: () => onPreview(null),
          onBlur: () => onPreview(null),
        }
      : {};
  const rankClue: Clue = { type: "rank", value: rank };

  useLayoutEffect(() => {
    if (colorRow === null) return;
    const el = rootRef.current;
    if (el === null) return;
    const anchor = el.offsetParent ?? el.parentElement;
    if (anchor === null) return;
    // Measure where the popover would sit if centred, not where it sits now:
    // judging the current position flips start/center on every re-render
    // (a hover preview re-renders), moving the buttons under the pointer.
    const anchorRect = anchor.getBoundingClientRect();
    const width = el.getBoundingClientRect().width;
    const centredLeft = anchorRect.left + anchorRect.width / 2 - width / 2;
    const viewportWidth = document.documentElement.clientWidth;
    if (centredLeft < 0) {
      setAlign("start");
    } else if (centredLeft + width > viewportWidth) {
      setAlign("end");
    } else {
      setAlign("center");
    }
  }, [colorRow]);

  const positionStyle: CSSProperties =
    colorRow === null || align === "center"
      ? { left: "50%", transform: "translateX(-50%)" }
      : align === "start"
        ? { left: 0 }
        : { right: 0, left: "auto" };

  return (
    <div
      ref={rootRef}
      data-testid="tile-clue-popover"
      role="menu"
      aria-label="Give a clue"
      className="absolute z-20 flex flex-col items-stretch gap-[length:var(--space-xs)] rounded-md border-2 p-[length:var(--space-xs)]"
      style={{
        top: "100%",
        ...positionStyle,
        marginTop: 4,
        backgroundColor: "var(--color-surface)",
        borderColor: "var(--color-border)",
        minWidth: 64,
        ...(colorRow !== null ? { width: "max-content" } : {}),
      }}
    >
      {colorOffered &&
        (colorRow === null ? (
          <button
            type="button"
            role="menuitem"
            data-testid="tile-clue-color"
            data-clue-value={suit}
            aria-label={`Give a ${suitVisual.label} clue`}
            title={choiceTitle({ type: "color", value: suit }, targetLabel, countFor({ type: "color", value: suit }))}
            disabled={colorDisabled}
            onClick={() => onGiveColor(suit)}
            {...previewHandlers({ type: "color", value: suit })}
            className="cursor-pointer whitespace-nowrap rounded px-[length:var(--space-xs)] py-[length:var(--space-xs)] text-[length:var(--text-label)] transition-colors hover:bg-[var(--color-bg)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
            style={{ color: suitVisual.hueVar, lineHeight: "var(--text-label--line-height)" }}
          >
            <ChoiceLabel label={suitVisual.label} count={countFor({ type: "color", value: suit })} compact={false} />
          </button>
        ) : (
          <div data-testid="clue-color-row" className="flex flex-row flex-nowrap gap-[length:var(--space-xs)]">
            {colorRow.map((value) => {
              const rowVisual = SUIT_VISUALS[value];
              const rowClue: Clue = { type: "color", value };
              return (
                <button
                  key={value}
                  type="button"
                  role="menuitem"
                  data-testid={`tile-clue-color-${value}`}
                  data-clue-value={value}
                  aria-label={`Give a ${rowVisual.label} clue`}
                  title={choiceTitle(rowClue, targetLabel, countFor(rowClue))}
                  disabled={colorDisabled}
                  onClick={() => onGiveColor(value)}
                  {...previewHandlers(rowClue)}
                  className="cursor-pointer whitespace-nowrap rounded px-[length:var(--space-xs)] py-[length:var(--space-xs)] text-[length:var(--text-label)] transition-colors hover:bg-[var(--color-bg)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                  style={{ color: rowVisual.hueVar, lineHeight: "var(--text-label--line-height)" }}
                >
                  <ChoiceLabel label={rowVisual.label} count={countFor(rowClue)} compact />
                </button>
              );
            })}
          </div>
        ))}
      <button
        type="button"
        role="menuitem"
        data-testid="tile-clue-rank"
        data-clue-value={String(rank)}
        aria-label={`Give a ${rank} clue`}
        title={choiceTitle(rankClue, targetLabel, countFor(rankClue))}
        disabled={rankDisabled}
        onClick={onGiveRank}
        {...previewHandlers(rankClue)}
        className="cursor-pointer whitespace-nowrap rounded px-[length:var(--space-xs)] py-[length:var(--space-xs)] text-[length:var(--text-label)] font-bold transition-colors hover:bg-[var(--color-bg)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
        style={{ color: "var(--color-text)", lineHeight: "var(--text-label--line-height)" }}
      >
        <ChoiceLabel label={clueValueLabel(rankClue)} count={countFor(rankClue)} compact={false} />
      </button>
    </div>
  );
}
