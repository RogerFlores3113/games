import { describe, expect, it } from "vitest";
import type { Variant } from "../../adapter";
import { applyHanabiAction } from "../actions";
import { checkHanabiGameEnd, currentScore } from "../endgame";
import { createHanabiState } from "../initial-state";
import { MAX_FUSES } from "../legality";
import { maxScoreFor, variantConfig } from "../variant";
import { hanabiGame } from "../adapter";
import type { HanabiState } from "../state";
import { chooseBotAction } from "./bot";
import { checkHanabiState } from "./check";
import { hanabiDevHooks as dev } from "./hooks";

const VARIANTS: readonly Variant[] = ["base", "rainbow", "black"];
const seats = (n: number) => Array.from({ length: n }, (_, i) => `s${i + 1}`);
const fresh = (variant: Variant, n = 3, seed = "t") => createHanabiState({ seatIds: seats(n), variant, seed });

function run(state: HanabiState, id: string, params: Record<string, string | number> = {}): HanabiState {
  const result = dev.runShortcut(state, id, params);
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

describe("Hanabi dev hooks", () => {
  it("are wired onto the adapter", () => {
    expect(hanabiGame.dev).toBe(dev);
  });

  for (const variant of VARIANTS) {
    describe(`${variant}`, () => {
      it("a fresh deal passes the state check", () => {
        for (const n of [2, 3, 4, 5]) expect(checkHanabiState(fresh(variant, n))).toEqual([]);
      });

      it("the bot plays a whole game through the real engine, never refused", () => {
        for (const n of [2, 5]) {
          let state = fresh(variant, n, `bot-${n}`);
          let moves = 0;
          for (;;) {
            const move = dev.botMove(state, state.seatIds);
            if (move === null) break;
            const result = applyHanabiAction(state, move.seatId, move.request);
            expect(result.ok).toBe(true);
            if (!result.ok) return;
            state = result.state;
            expect(checkHanabiState(state)).toEqual([]);
            expect(++moves).toBeLessThan(400);
          }
          expect(checkHanabiGameEnd(state)).not.toBeNull();
        }
      });

      it("redeal is seeded: the same seed deals the same game, in the chosen variant", () => {
        const a = run(fresh(variant), "redeal", { seed: "42", variant: "black" });
        const b = run(fresh(variant, 3, "other"), "redeal", { seed: "42", variant: "black" });
        expect(a).toEqual(b);
        expect(a.variant).toBe("black");
        expect(run(fresh(variant), "redeal", { seed: "43", variant }).deck).not.toEqual(run(fresh(variant), "redeal", { seed: "42", variant }).deck);
      });

      it("play-turns leaves a real history with clues on the table", () => {
        const state = run(fresh(variant), "play-turns", { turns: 12 });
        expect(state.history.filter((e) => e.type !== "draw")).toHaveLength(12);
        expect(state.hands.some((hand) => hand.slots.some((slot) => slot.facts.positiveClues.length > 0))).toBe(true);
      });

      it("final-round runs the deck out without moving the stacks", () => {
        const before = run(fresh(variant), "play-turns", { turns: 6 });
        const state = run(before, "final-round");
        expect(state.deck).toHaveLength(0);
        expect(state.finalTurnsRemaining).toBe(state.seatIds.length);
        expect(state.stacks).toEqual(before.stacks);
        expect(checkHanabiGameEnd(state)).toBeNull();
      });

      it("tokens sets clues and fuses (one fuse left)", () => {
        const state = run(fresh(variant), "tokens", { clues: 1, fuses: MAX_FUSES - 1 });
        expect([state.clueTokens, state.fuses]).toEqual([1, 2]);
        expect(dev.runShortcut(state, "tokens", { clues: 9, fuses: 0 }).ok).toBe(false);
      });

      it("win and lose end the game", () => {
        const won = run(fresh(variant), "win");
        expect(checkHanabiGameEnd(won)?.reason).toBe("all_stacks_complete");
        expect(currentScore(won)).toBe(maxScoreFor(variantConfig(variant)));
        expect(checkHanabiGameEnd(run(fresh(variant), "lose"))?.reason).toBe("fuses_exhausted");
        expect(dev.runShortcut(won, "lose", {}).ok).toBe(false);
      });

      it("stack raises and lowers a stack, keeping every card", () => {
        const suit = variantConfig(variant).suits.at(-1)!;
        const raised = run(fresh(variant), "stack", { suit, height: 4 });
        expect(raised.stacks.find((s) => s.suit === suit)!.playedRanks).toHaveLength(4);
        const lowered = run(raised, "stack", { suit, height: 1 });
        expect(lowered.stacks.find((s) => s.suit === suit)!.playedRanks).toHaveLength(1);
        expect(checkHanabiState(lowered)).toEqual([]);
      });

      it("give-card puts the asked-for card in the slot", () => {
        const suit = variantConfig(variant).suits.at(-1)!;
        const state = run(fresh(variant), "give-card", { seat: "s1", slot: 2, suit, rank: "5" });
        expect(state.hands[0]!.slots[1]!.card).toMatchObject({ suit, rank: 5 });
      });
    });
  }

  it("turn hands the move to the chosen seat", () => {
    expect(run(fresh("base"), "turn", { seat: "s3" }).turnIndex).toBe(2);
  });

  it("refuses an unknown shortcut and bad params readably", () => {
    expect(dev.runShortcut(fresh("base"), "nope", {})).toEqual({ ok: false, error: "unknown shortcut nope" });
    const bad = dev.runShortcut(fresh("base"), "play-turns", { turns: 0 });
    expect(bad.ok).toBe(false);
  });

  it("botMove only moves for the seats it was given", () => {
    const state = fresh("base");
    expect(dev.botMove(state, ["s2"])).toBeNull();
    expect(dev.botMove(state, ["s1"])?.seatId).toBe("s1");
    expect(chooseBotAction(run(state, "lose"))).toBeNull();
  });

  it("check catches a broken state", () => {
    const state = fresh("base");
    const lost = { ...state, deck: state.deck.slice(1) };
    expect(checkHanabiState(lost).join("\n")).toMatch(/the deck has \d, the state has \d/);
    expect(checkHanabiState({ ...state, clueTokens: 9 })).toContain("clueTokens must be 0 to 8.");
  });

  it("milestone changes at the final round and at the end", () => {
    const state = fresh("base");
    const final = run(state, "final-round");
    expect(new Set([dev.milestone(state), dev.milestone(final), dev.milestone(run(state, "lose"))]).size).toBe(3);
  });

  it("inspect shows every hand and the deck in draw order", () => {
    const state = fresh("rainbow");
    const sections = dev.inspect(state);
    const text = sections.map((s) => `${s.title}\n${s.lines.join("\n")}`).join("\n");
    expect(text).toContain("rainbow variant, 3 seats");
    expect(text).toContain("legend: R red, Y yellow, G green, B blue, W white, M rainbow");
    expect(sections.find((s) => s.title.startsWith("Hands"))!.lines).toHaveLength(3);
    expect(text).toContain("(+");
  });
});
