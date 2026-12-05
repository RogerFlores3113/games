// Hanabi's dev-mode surface (GameDevHooks). Everything here sees the WHOLE
// state, every hand included, so the worker sends its output only to the
// dev socket that asked, and only on a worker started with DEV_MODE.

import type { DevInspectSection, DevShortcut, GameDevHooks } from "../../adapter";
import { checkHanabiGameEnd, currentScore } from "../endgame";
import { activeSeatId, MAX_CLUE_TOKENS, MAX_FUSES } from "../legality";
import { maxScoreFor, variantConfig } from "../variant";
import type { HanabiCard, HanabiState } from "../state";
import { chooseBotAction } from "./bot";
import { cardLabel, suitLegend } from "./cards";
import { checkHanabiState } from "./check";
import { DEV_SHORTCUTS, type ShortcutDef } from "./shortcuts";

/** How many upcoming deck cards the inspect view lists. */
const DECK_PREVIEW = 15;

function inspectHanabi(state: HanabiState): DevInspectSection[] {
  const config = variantConfig(state.variant);
  const ended = checkHanabiGameEnd(state);
  const finalRound = state.finalTurnsRemaining === null ? "not started" : `${state.finalTurnsRemaining} turn(s) left`;
  const labels = (cards: readonly Pick<HanabiCard, "suit" | "rank">[]) =>
    cards.length === 0 ? "(none)" : cards.map(cardLabel).join(" ");
  const upcoming = state.deck.slice(0, DECK_PREVIEW);
  const more = state.deck.length - upcoming.length;
  return [
    {
      title: "Table",
      lines: [
        `${state.variant} variant, ${state.seatIds.length} seats, ${state.history.filter((e) => e.type !== "draw").length} moves made, ${activeSeatId(state)} to act`,
        `score ${currentScore(state)}/${maxScoreFor(config)}, clues ${state.clueTokens}/${MAX_CLUE_TOKENS}, fuses ${state.fuses}/${MAX_FUSES}, deck ${state.deck.length}`,
        `final round: ${finalRound}${ended === null ? "" : `; game over (${ended.reason.replaceAll("_", " ")}, ${ended.band})`}`,
        `legend: ${suitLegend(config)}`,
      ],
    },
    {
      title: "Hands (left to right)",
      lines: state.hands.map((hand) => `${hand.seatId}: ${labels(hand.slots.map((slot) => slot.card))}`),
    },
    {
      title: "Deck (next draw first)",
      lines: [`${labels(upcoming)}${more > 0 ? ` (+${more} more)` : ""}`],
    },
    {
      title: "Stacks",
      lines: state.stacks.map((stack) => `${stack.suit}: ${stack.playedRanks.length === 0 ? "-" : stack.playedRanks.join(" ")}`),
    },
    {
      title: "Discard",
      lines: [labels(state.discard)],
    },
  ];
}

export const hanabiDevHooks: GameDevHooks<HanabiState> = {
  seatIds: (state) => state.seatIds,

  check: (state) => checkHanabiState(state),

  shortcuts: (state): DevShortcut[] =>
    Object.entries<ShortcutDef>(DEV_SHORTCUTS).map(([id, def]) => ({
      id,
      label: def.label,
      group: def.group,
      fields: def.fields(state),
      ...(def.toolbar === undefined ? {} : { toolbar: def.toolbar }),
    })),

  runShortcut(state, id, params) {
    if (!Object.hasOwn(DEV_SHORTCUTS, id)) return { ok: false, error: `unknown shortcut ${id}` };
    const def: ShortcutDef = DEV_SHORTCUTS[id as keyof typeof DEV_SHORTCUTS];
    let next: HanabiState;
    try {
      next = def.apply(state, params);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    const problems = checkHanabiState(next);
    if (problems.length > 0) return { ok: false, error: `shortcut ${id} produced an invalid state: ${problems.join("; ")}` };
    return { ok: true, state: next };
  },

  botMove(state, seatIds) {
    if (checkHanabiGameEnd(state) !== null) return null;
    const seatId = activeSeatId(state);
    if (!seatIds.includes(seatId)) return null;
    const request = chooseBotAction(state);
    return request === null ? null : { seatId, request };
  },

  // Changes when the final round starts and when the game ends, so
  // autoplay's milestone stop plays up to the next of those.
  milestone: (state) => `${state.finalTurnsRemaining === null ? "deck" : "final"}:${checkHanabiGameEnd(state) === null ? "on" : "over"}`,

  inspect: inspectHanabi,
};
