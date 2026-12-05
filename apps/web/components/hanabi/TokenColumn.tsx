"use client";

import { useEffect, useRef, useState } from "react";
import { FUSE_LOST_FLASH_MS, lostFuseSlots } from "../../lib/hanabi-action-log";
import {
  CLUE_TOKEN_COLUMNS,
  MAX_CLUE_TOKENS,
  MAX_FUSE_TOKENS,
  TOKEN_AREA_HEIGHT_PX,
  TOKEN_AREA_WIDTH_PX,
  TOKEN_DISC_PX,
  TOKEN_GAP_PX,
  tokenRunHeightPx,
} from "../../lib/layout-budget";
import { ClueTokenArt } from "./ClueTokenArt";
import { FuseTokenArt } from "./FuseTokenArt";

export interface TokenColumnProps {
  clueTokens: number;
  fusesRemaining: number;
  /** D-29: while the socket is degraded the view is stale, so the fuse
   * baseline resets and a fuse lost during an outage never flares on the
   * resync (panel round 2, same rule as the fly-to and misplay mark). */
  reconnecting?: boolean;
}

const CLUE_RUN_HEIGHT_PX = tokenRunHeightPx(MAX_CLUE_TOKENS, CLUE_TOKEN_COLUMNS);
const FUSE_RUN_HEIGHT_PX = tokenRunHeightPx(MAX_FUSE_TOKENS, 1);

/**
 * D-16/D-18/D-19/BOARD-02/BOARD-03: the right-hand token area of the
 * tableau — a fixed grid of clue-token slots (black disc, blue-outlined "?")
 * beside a fixed column of fuse-token slots (black disc, yellow explosion,
 * orange-red rim), per the owner's literal description.
 *
 * Owner review (06.2-14, UAT gaps 1/4/5/6): the token area is now a FIXED
 * reservation, not one derived from a caller-supplied height. It always
 * renders `MAX_CLUE_TOKENS` clue slots (2 columns x 4 rows) and
 * `MAX_FUSE_TOKENS` fuse slots (1 column), each `TOKEN_DISC_PX` square,
 * whether or not the token remains — a spent token's slot stays reserved
 * but empty (BOARD-03, D-19: removed from the DOM, never dimmed or faded in
 * place). The visible "{n} clues left" / "{n} fuses left" text is gone from
 * the board (UAT gap 6); it survives only as an `sr-only` span inside the
 * same fixed-size run container so screen readers, `table-render.test.ts`
 * and the Playwright specs reading `textContent` all still see it.
 *
 * Third owner review (06.2-22, UAT gap 20, "Hint tokens and Fuses are too
 * large — cut by 33%"): `TOKEN_DISC_PX` cut from the second-review 40px
 * (2x the original 20px) down to 27px.
 *
 * Filled slots are clamped to `MAX_CLUE_TOKENS`/`MAX_FUSE_TOKENS`
 * (T-06.2-35) so a malformed frame reporting an out-of-range count cannot
 * grow the reserved box past its fixed footprint.
 *
 * Panel round 1 (misplay feedback): when the fuse count drops after mount,
 * the slot that just emptied briefly hosts the lost token wrapped in
 * `.anim-fuse-lost` (globals.css: a red flare that shrinks away) for
 * `FUSE_LOST_FLASH_MS`, then renders empty again — the slot's resting state
 * is still exactly D-19's "removed, never left behind". The first render
 * (refresh) never flashes, and neither does the first view after a
 * reconnect: the baseline is dropped while `reconnecting` is true and
 * re-taken from the resynced count. The flaring token carries its own
 * testid, so `fuse-token` still counts only the fuses that remain.
 */
export function TokenColumn({ clueTokens, fusesRemaining, reconnecting = false }: TokenColumnProps) {
  const clueSlotsFilled = Math.max(0, Math.min(clueTokens, MAX_CLUE_TOKENS));
  const fuseSlotsFilled = Math.max(0, Math.min(fusesRemaining, MAX_FUSE_TOKENS));

  const prevFusesRef = useRef<number | null>(null);
  const [lostSlots, setLostSlots] = useState<ReadonlySet<number>>(new Set());
  const lostClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (lostClearTimerRef.current !== null) clearTimeout(lostClearTimerRef.current);
    },
    [],
  );

  // Same "timer in a ref, not the effect's cleanup" shape as Table.tsx's
  // stack flash (WR-01), so a frame inside the window cannot cancel it.
  useEffect(() => {
    if (reconnecting) {
      prevFusesRef.current = null;
      return;
    }
    const prev = prevFusesRef.current;
    prevFusesRef.current = fuseSlotsFilled;
    const slots = lostFuseSlots(prev, fuseSlotsFilled);
    if (slots.length === 0) return;
    setLostSlots(new Set(slots));
    if (lostClearTimerRef.current !== null) clearTimeout(lostClearTimerRef.current);
    lostClearTimerRef.current = setTimeout(() => {
      lostClearTimerRef.current = null;
      setLostSlots(new Set());
    }, FUSE_LOST_FLASH_MS);
  }, [fuseSlotsFilled, reconnecting]);

  return (
    <div
      className="flex items-start"
      style={{ height: TOKEN_AREA_HEIGHT_PX, width: TOKEN_AREA_WIDTH_PX, gap: TOKEN_GAP_PX * 4 }}
    >
      <div data-testid="clue-tokens" data-count={clueTokens} style={{ height: CLUE_RUN_HEIGHT_PX }}>
        <div
          aria-hidden="true"
          className="grid"
          style={{ gridTemplateColumns: `repeat(${CLUE_TOKEN_COLUMNS}, ${TOKEN_DISC_PX}px)`, gap: TOKEN_GAP_PX }}
        >
          {Array.from({ length: MAX_CLUE_TOKENS }, (_, i) =>
            i < clueSlotsFilled ? (
              <span key={i} data-testid="clue-token" style={{ width: TOKEN_DISC_PX, height: TOKEN_DISC_PX }}>
                <ClueTokenArt size={TOKEN_DISC_PX} />
              </span>
            ) : (
              <span
                key={i}
                data-testid="clue-token-slot-empty"
                style={{ width: TOKEN_DISC_PX, height: TOKEN_DISC_PX }}
              />
            ),
          )}
        </div>
        <span className="sr-only">{clueTokens} clues left</span>
      </div>

      <div data-testid="fuse-tokens" data-count={fusesRemaining} style={{ height: FUSE_RUN_HEIGHT_PX }}>
        <div aria-hidden="true" className="flex flex-col" style={{ gap: TOKEN_GAP_PX }}>
          {Array.from({ length: MAX_FUSE_TOKENS }, (_, i) =>
            i < fuseSlotsFilled ? (
              <span key={i} data-testid="fuse-token" style={{ width: TOKEN_DISC_PX, height: TOKEN_DISC_PX }}>
                <FuseTokenArt size={TOKEN_DISC_PX} />
              </span>
            ) : (
              <span
                key={i}
                data-testid="fuse-token-slot-empty"
                style={{ width: TOKEN_DISC_PX, height: TOKEN_DISC_PX }}
              >
                {lostSlots.has(i) && (
                  <span data-testid="fuse-token-lost" className="anim-fuse-lost">
                    <FuseTokenArt size={TOKEN_DISC_PX} />
                  </span>
                )}
              </span>
            ),
          )}
        </div>
        <span className="sr-only">{fusesRemaining} fuses left</span>
      </div>
    </div>
  );
}
