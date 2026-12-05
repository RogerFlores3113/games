import { describe, expect, it } from "vitest";
import type { HanabiView } from "@games/rules";
import {
  actionAfterReconnectText,
  actionConnectionLostText,
  actionRejectedText,
  actionLateConfirmedText,
  actionStalledText,
  actionTimedOutText,
  classifyActionError,
  isPendingActionConfirmed,
  isTrackedRequestType,
  STILL_SENDING_TEXT,
  pendingActionFor,
  resolvePendingOnView,
  type PendingAction,
} from "./hanabi-pending-action";

type History = HanabiView["history"];
type Game = Pick<HanabiView, "history" | "yourSeatId" | "yourHand">;

const ME = "seat-me";

function hand(...ids: string[]): HanabiView["yourHand"] {
  return ids.map((id) => ({ id }) as HanabiView["yourHand"][number]);
}

function game(history: History, handIds: string[] = ["c1", "c2", "c3"]): Game {
  return { history, yourSeatId: ME, yourHand: hand(...handIds) };
}

const clueHistory: History = [
  {
    turn: 0,
    type: "clue",
    seatId: "seat-2",
    targetSeatId: ME,
    clue: { type: "color", value: "red" },
    touchedCardIds: ["c1"],
  },
];

describe("pendingActionFor", () => {
  it("records a play with the card, the history length and the drop offset", () => {
    expect(pendingActionFor({ type: "play", cardId: "c2" }, game(clueHistory), { x: 10, y: -80 })).toEqual({
      kind: "play",
      cardId: "c2",
      targetSeatId: null,
      baseHistoryLength: 1,
      dropOffset: { x: 10, y: -80 },
    });
  });

  it("records a discard without a drop offset for a key press", () => {
    expect(pendingActionFor({ type: "discard", cardId: "c1" }, game([]))).toMatchObject({
      kind: "discard",
      cardId: "c1",
      dropOffset: null,
    });
  });

  it("records a clue by its target seat", () => {
    expect(pendingActionFor({ type: "clue", targetSeatId: "seat-2" }, game([]), { x: 1, y: 1 })).toEqual({
      kind: "clue",
      cardId: null,
      targetSeatId: "seat-2",
      baseHistoryLength: 0,
      dropOffset: null,
    });
  });

  it("returns null for the reorders, which keep their own optimistic order", () => {
    expect(pendingActionFor({ type: "reorder" }, game([]))).toBeNull();
    expect(pendingActionFor({ type: "reorderDiscard" }, game([]))).toBeNull();
  });
});

describe("isPendingActionConfirmed", () => {
  const play: PendingAction = {
    kind: "play",
    cardId: "c2",
    targetSeatId: null,
    baseHistoryLength: 1,
    dropOffset: null,
  };

  it("is false while the view has nothing new and the card is still in hand", () => {
    expect(isPendingActionConfirmed(play, game(clueHistory))).toBe(false);
  });

  it("is true once my own play of that card is in history (a misplay is a play entry too)", () => {
    const history: History = [
      ...clueHistory,
      { turn: 1, type: "play", seatId: ME, cardId: "c2", suit: "red", rank: 1, success: false },
    ];
    expect(isPendingActionConfirmed(play, game(history, ["c1", "c2", "c3"]))).toBe(true);
  });

  it("ignores a matching entry that predates the move", () => {
    const pending = { ...play, baseHistoryLength: 2 };
    const history: History = [
      ...clueHistory,
      { turn: 1, type: "play", seatId: ME, cardId: "c2", suit: "red", rank: 1, success: true },
    ];
    expect(isPendingActionConfirmed(pending, game(history))).toBe(false);
  });

  it("ignores another seat's entry and a different kind", () => {
    const history: History = [
      ...clueHistory,
      { turn: 1, type: "discard", seatId: ME, cardId: "c2", suit: "red", rank: 1 },
      { turn: 2, type: "play", seatId: "seat-2", cardId: "c2", suit: "red", rank: 1, success: true },
    ];
    expect(isPendingActionConfirmed(play, game(history))).toBe(false);
  });

  it("falls back to the card having left my hand", () => {
    expect(isPendingActionConfirmed(play, game(clueHistory, ["c1", "c3", "c9"]))).toBe(true);
  });

  it("confirms a clue by my clue entry to the same seat", () => {
    const clue: PendingAction = {
      kind: "clue",
      cardId: null,
      targetSeatId: "seat-2",
      baseHistoryLength: 1,
      dropOffset: null,
    };
    const toOther: History = [
      ...clueHistory,
      { turn: 1, type: "clue", seatId: ME, targetSeatId: "seat-3", clue: { type: "rank", value: 1 }, touchedCardIds: [] },
    ];
    expect(isPendingActionConfirmed(clue, game(toOther))).toBe(false);
    const toTarget: History = [
      ...clueHistory,
      { turn: 1, type: "clue", seatId: ME, targetSeatId: "seat-2", clue: { type: "rank", value: 1 }, touchedCardIds: [] },
    ];
    expect(isPendingActionConfirmed(clue, game(toTarget))).toBe(true);
  });
});

describe("notice copy", () => {
  it("names the rule a refusal broke when the server sent a known code", () => {
    expect(actionRejectedText("play", "not_your_turn")).toBe("Not accepted: It's not your turn.");
    expect(actionRejectedText("discard", "discard_at_max_clues")).toBe(
      "Not accepted: You can't discard with 8 clue tokens.",
    );
  });

  it("falls back to a generic line for an unknown or missing code", () => {
    expect(actionRejectedText("clue", null)).toBe("The table didn't accept your clue.");
    expect(actionRejectedText(null, "something_new")).toBe("The table didn't accept your move.");
  });

  it("words the timeout, the drop and the after-reconnect outcome", () => {
    expect(actionStalledText("play")).toBe("No reply yet. Checking your play…");
    expect(actionTimedOutText("play")).toBe("No reply to your play. Check the table before trying again.");
    expect(actionLateConfirmedText("discard")).toBe("Your discard went through.");
    expect(STILL_SENDING_TEXT).toBe("Wait: your last move is still sending.");
    expect(actionConnectionLostText("discard")).toBe("Connection dropped. Checking your discard…");
    expect(actionAfterReconnectText("play", true)).toBe("Reconnected. Your play went through.");
    expect(actionAfterReconnectText("clue", false)).toBe("Reconnected. Your clue didn't reach the table.");
  });
});

describe("classifyActionError", () => {
  it("rejects the in-flight move only when it was the last request and the error carries a rules code", () => {
    expect(classifyActionError({ hasPending: true, lastSentType: "play", gameErrorCode: "not_your_turn" })).toBe("reject");
    expect(classifyActionError({ hasPending: true, lastSentType: "clue", gameErrorCode: "no_clue_tokens" })).toBe("reject");
  });

  it("never pins a refused reorder or regroup on the move, and shows nothing for it", () => {
    for (const lastSentType of ["reorder", "reorderDiscard"] as const) {
      expect(classifyActionError({ hasPending: true, lastSentType, gameErrorCode: "card_not_in_hand" })).toBe("ignore");
      expect(classifyActionError({ hasPending: false, lastSentType, gameErrorCode: "card_not_in_hand" })).toBe("ignore");
    }
  });

  it("ignores an error without a rules code, or before anything was sent", () => {
    expect(classifyActionError({ hasPending: true, lastSentType: "play", gameErrorCode: null })).toBe("ignore");
    expect(classifyActionError({ hasPending: false, lastSentType: null, gameErrorCode: "not_your_turn" })).toBe("ignore");
  });

  it("shows a late refusal of a play/discard/clue with nothing in flight as a notice only", () => {
    expect(classifyActionError({ hasPending: false, lastSentType: "discard", gameErrorCode: "discard_at_max_clues" })).toBe(
      "notice",
    );
  });

  it("tracks only play, discard and clue", () => {
    expect(isTrackedRequestType("play")).toBe(true);
    expect(isTrackedRequestType("discard")).toBe(true);
    expect(isTrackedRequestType("clue")).toBe(true);
    expect(isTrackedRequestType("reorder")).toBe(false);
    expect(isTrackedRequestType("reorderDiscard")).toBe(false);
    expect(isTrackedRequestType(null)).toBe(false);
  });
});

describe("resolvePendingOnView", () => {
  const pending: PendingAction = { kind: "play", cardId: "c1", targetSeatId: null, baseHistoryLength: 0, dropOffset: null };
  const waiting = { history: [], yourSeatId: "me", yourHand: [{ id: "c1" }] } as unknown as HanabiView;
  const landed = { history: [], yourSeatId: "me", yourHand: [] } as unknown as HanabiView;

  it("a live frame without the move keeps waiting, with no notice", () => {
    expect(resolvePendingOnView(pending, waiting, { resynced: false, stalled: false })).toEqual({ outcome: "wait" });
    expect(resolvePendingOnView(pending, waiting, { resynced: false, stalled: true })).toEqual({ outcome: "wait" });
  });

  it("a live confirmation is silent, unless the player was told it was being checked", () => {
    expect(resolvePendingOnView(pending, landed, { resynced: false, stalled: false })).toEqual({
      outcome: "confirmed",
      notice: null,
    });
    expect(resolvePendingOnView(pending, landed, { resynced: false, stalled: true })).toEqual({
      outcome: "confirmed",
      notice: "Your play went through.",
    });
  });

  it("the first view after a real reconnect decides the move either way", () => {
    expect(resolvePendingOnView(pending, landed, { resynced: true, stalled: false })).toEqual({
      outcome: "confirmed",
      notice: "Reconnected. Your play went through.",
    });
    expect(resolvePendingOnView(pending, waiting, { resynced: true, stalled: true })).toEqual({
      outcome: "lost",
      notice: "Reconnected. Your play didn't reach the table.",
    });
  });
});
