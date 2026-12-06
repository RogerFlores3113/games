// The real Hanabi GameAdapter (D-01/D-03), composing every module from plans
// 01-04 behind the same five-member GameAdapter object literal
// forehead-card.ts:103 demonstrates. `toPlayerView` is the ONLY exit point
// from state — this file adds no whole-state serializer, matching
// adapter.ts's file-level invariant #3. `applyAction`/`toPlayerView`/
// `checkGameEnd` contain no logic of their own; they delegate entirely to
// actions.ts/projection.ts/endgame.ts.

import type { AdapterError, GameAdapter, GameEndResult, Variant } from "../adapter";
import { applyHanabiAction } from "./actions";
import { checkHanabiGameEnd } from "./endgame";
import { createHanabiState } from "./initial-state";
import { toHanabiPlayerView } from "./projection";
import { hanabiDevHooks } from "./dev/hooks";
import type { HanabiAction, HanabiState } from "./state";

export const hanabiGame: GameAdapter<HanabiState, HanabiAction, Variant, GameEndResult, AdapterError> = {
  id: "hanabi",

  createInitialState({ seatIds, config: variant, seed }): HanabiState {
    return createHanabiState({ seatIds, variant, seed });
  },

  applyAction(state, actorSeatId, request) {
    return applyHanabiAction(state, actorSeatId, request);
  },

  toPlayerView(state, seatId) {
    return toHanabiPlayerView(state, seatId);
  },

  checkGameEnd(state) {
    return checkHanabiGameEnd(state);
  },

  // Dev mode only: the room layer calls these only on a worker started with
  // DEV_MODE (apps/worker/src/dev-mode.ts). They see the whole state, and
  // their output goes only to the dev socket that asked (dev-room.ts).
  dev: hanabiDevHooks,
};
