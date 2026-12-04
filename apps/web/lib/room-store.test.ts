import { beforeEach, describe, expect, it } from "vitest";
import type { RoomView, SeatToken, ServerMessage } from "@games/schema";
import { useRoomStore } from "./room-store";

const FAKE_SEAT_TOKEN = "a".repeat(24) as SeatToken;

function makeView(overrides: Partial<RoomView> = {}): RoomView {
  return {
    code: "ABC123" as RoomView["code"],
    gameId: "hanabi",
    gameDisplayName: "Hanabi",
    config: "base",
    limits: { min: 2, max: 5 },
    status: "lobby",
    hostSeatId: "seat-1",
    youSeatId: "seat-1",
    seats: [
      { seatId: "seat-1", displayLabel: "Roger", connected: true, isHost: true },
    ],
    game: null,
    ...overrides,
  };
}

beforeEach(() => {
  useRoomStore.getState().reset();
});

describe("room-store", () => {
  it("starts in the connecting status with no view", () => {
    const state = useRoomStore.getState();
    expect(state.status).toBe("connecting");
    expect(state.view).toBeNull();
    expect(state.seatId).toBeNull();
    expect(state.refusalReason).toBeNull();
  });

  it("setStatus updates only the status field", () => {
    useRoomStore.getState().setStatus("joining");
    expect(useRoomStore.getState().status).toBe("joining");
    expect(useRoomStore.getState().view).toBeNull();
  });

  describe("applyServerMessage", () => {
    it('"joined" sets view, seatId and status to seated', () => {
      const view = makeView();
      const message: ServerMessage = {
        type: "joined",
        seatId: "seat-1",
        seatToken: FAKE_SEAT_TOKEN,
        view,
      };
      useRoomStore.getState().applyServerMessage(message);
      const state = useRoomStore.getState();
      expect(state.view).toEqual(view);
      expect(state.seatId).toBe("seat-1");
      expect(state.status).toBe("seated");
      expect(state.refusalReason).toBeNull();
    });

    it('"state" replaces the view and sets status to seated', () => {
      const firstView = makeView();
      useRoomStore.getState().applyServerMessage({
        type: "state",
        view: firstView,
      });
      expect(useRoomStore.getState().view).toEqual(firstView);
      expect(useRoomStore.getState().status).toBe("seated");

      const secondView = makeView({
        seats: [
          { seatId: "seat-1", displayLabel: "Roger", connected: true, isHost: true },
          { seatId: "seat-2", displayLabel: "Alex", connected: true, isHost: false },
        ],
      });
      useRoomStore.getState().applyServerMessage({ type: "state", view: secondView });
      expect(useRoomStore.getState().view).toEqual(secondView);
    });

    it('"refused" clears view to null and records the reason', () => {
      // Seed a view first, to prove refusal clears stale state rather than
      // leaving a partial table visible (ROOM-07/D-14).
      useRoomStore.getState().applyServerMessage({ type: "state", view: makeView() });
      expect(useRoomStore.getState().view).not.toBeNull();

      useRoomStore.getState().applyServerMessage({ type: "refused", reason: "in_progress" });
      const state = useRoomStore.getState();
      expect(state.view).toBeNull();
      expect(state.status).toBe("refused");
      expect(state.refusalReason).toBe("in_progress");
    });

    it('"superseded" sets status without touching the view', () => {
      const view = makeView();
      useRoomStore.getState().applyServerMessage({ type: "state", view });
      useRoomStore.getState().applyServerMessage({ type: "superseded" });
      const state = useRoomStore.getState();
      expect(state.status).toBe("superseded");
      expect(state.view).toEqual(view);
    });

    it('"error" does not mutate view, status, or seatId', () => {
      const view = makeView();
      useRoomStore.getState().applyServerMessage({ type: "joined", seatId: "seat-1", seatToken: FAKE_SEAT_TOKEN, view });
      const before = useRoomStore.getState();

      useRoomStore.getState().applyServerMessage({ type: "error", code: "not_host" });

      const after = useRoomStore.getState();
      expect(after.view).toEqual(before.view);
      expect(after.status).toBe(before.status);
      expect(after.seatId).toBe(before.seatId);
    });
  });

  describe("WR-05: a server error while joining is a failed join, not silence", () => {
    it('"error" while joining sets status join_failed and records the code', () => {
      useRoomStore.getState().setStatus("joining");
      useRoomStore.getState().applyServerMessage({ type: "error", code: "bad_request" });
      const state = useRoomStore.getState();
      expect(state.status).toBe("join_failed");
      expect(state.joinError).toBe("bad_request");
      expect(state.view).toBeNull();
    });

    it('"error" after being seated still leaves status untouched', () => {
      useRoomStore.getState().applyServerMessage({ type: "state", view: makeView() });
      useRoomStore.getState().applyServerMessage({ type: "error", code: "not_host" });
      expect(useRoomStore.getState().status).toBe("seated");
      expect(useRoomStore.getState().joinError).toBeNull();
    });

    it('panel r1: "error" after being seated is recorded as actionError, with an increasing seq', () => {
      useRoomStore.getState().applyServerMessage({ type: "state", view: makeView() });
      useRoomStore.getState().applyServerMessage({
        type: "error",
        code: "bad_request",
        gameError: { gameId: "hanabi", code: "not_your_turn" },
      });
      const first = useRoomStore.getState().actionError;
      expect(first).toMatchObject({ code: "bad_request", gameErrorCode: "not_your_turn" });

      useRoomStore.getState().applyServerMessage({ type: "error", code: "not_host" });
      const second = useRoomStore.getState().actionError;
      expect(second).toMatchObject({ code: "not_host", gameErrorCode: null });
      expect(second!.seq).toBeGreaterThan(first!.seq);
    });

    it("panel r1: reset() clears actionError but never rewinds its seq", () => {
      useRoomStore.getState().applyServerMessage({ type: "state", view: makeView() });
      useRoomStore.getState().applyServerMessage({ type: "error", code: "not_host" });
      const before = useRoomStore.getState().actionError!.seq;
      useRoomStore.getState().reset();
      expect(useRoomStore.getState().actionError).toBeNull();
      useRoomStore.getState().applyServerMessage({ type: "state", view: makeView() });
      useRoomStore.getState().applyServerMessage({ type: "error", code: "not_host" });
      expect(useRoomStore.getState().actionError!.seq).toBeGreaterThan(before);
    });

    it("resyncEpoch moves on a joined frame and on the first state after a reconnect, never on a live state", () => {
      const store = () => useRoomStore.getState();
      store().applyServerMessage({ type: "joined", seatId: "seat-1", seatToken: FAKE_SEAT_TOKEN, view: makeView() });
      const afterJoin = store().resyncEpoch;

      store().applyServerMessage({ type: "state", view: makeView() });
      expect(store().resyncEpoch).toBe(afterJoin);

      // A real drop: the first view after it is a resync.
      store().setStatus("reconnecting");
      store().applyServerMessage({ type: "state", view: makeView() });
      const afterResync = store().resyncEpoch;
      expect(afterResync).not.toBe(afterJoin);

      // A resume "verify" answered by a live frame: room-socket settles the
      // status back to "seated" first, so the frame is not a resync.
      store().setStatus("reconnecting");
      store().setStatus("seated");
      store().applyServerMessage({ type: "state", view: makeView() });
      expect(store().resyncEpoch).toBe(afterResync);

      store().applyServerMessage({ type: "joined", seatId: "seat-1", seatToken: FAKE_SEAT_TOKEN, view: makeView() });
      expect(store().resyncEpoch).not.toBe(afterResync);
    });

    it('panel r1: an "error" while joining is a failed join, not an actionError', () => {
      useRoomStore.getState().setStatus("joining");
      useRoomStore.getState().applyServerMessage({ type: "error", code: "bad_request" });
      expect(useRoomStore.getState().actionError).toBeNull();
    });

    it('"error" while reconnecting also sets status join_failed (same as "joining")', () => {
      useRoomStore.getState().applyServerMessage({ type: "state", view: makeView() });
      useRoomStore.getState().setStatus("reconnecting");
      useRoomStore.getState().applyServerMessage({ type: "error", code: "bad_request" });
      const state = useRoomStore.getState();
      expect(state.status).toBe("join_failed");
      expect(state.joinError).toBe("bad_request");
      expect(state.view).toBeNull();
    });
  });

  describe("D-05: reconnecting keeps the last view", () => {
    it("setStatus(\"reconnecting\") with a view present leaves view and seatId untouched", () => {
      const view = makeView();
      useRoomStore.getState().applyServerMessage({
        type: "joined",
        seatId: "seat-1",
        seatToken: FAKE_SEAT_TOKEN,
        view,
      });
      const before = useRoomStore.getState();

      useRoomStore.getState().setStatus("reconnecting");

      const after = useRoomStore.getState();
      expect(after.status).toBe("reconnecting");
      expect(after.view).toEqual(before.view);
      expect(after.seatId).toBe(before.seatId);
    });

    it('from "reconnecting", a "state" frame sets status "seated" and replaces the view', () => {
      useRoomStore.getState().applyServerMessage({ type: "state", view: makeView() });
      useRoomStore.getState().setStatus("reconnecting");

      const newView = makeView({
        seats: [
          { seatId: "seat-1", displayLabel: "Roger", connected: true, isHost: true },
          { seatId: "seat-2", displayLabel: "Alex", connected: true, isHost: false },
        ],
      });
      useRoomStore.getState().applyServerMessage({ type: "state", view: newView });

      const state = useRoomStore.getState();
      expect(state.status).toBe("seated");
      expect(state.view).toEqual(newView);
    });

    it('from "reconnecting", a "joined" frame sets status "seated"', () => {
      useRoomStore.getState().applyServerMessage({ type: "state", view: makeView() });
      useRoomStore.getState().setStatus("reconnecting");

      useRoomStore.getState().applyServerMessage({
        type: "joined",
        seatId: "seat-1",
        seatToken: FAKE_SEAT_TOKEN,
        view: makeView(),
      });

      expect(useRoomStore.getState().status).toBe("seated");
    });

    it('a "superseded" frame keeps the view (needed so "Use this tab" can show the banner over the last board)', () => {
      const view = makeView();
      useRoomStore.getState().applyServerMessage({ type: "state", view });
      useRoomStore.getState().applyServerMessage({ type: "superseded" });
      const state = useRoomStore.getState();
      expect(state.status).toBe("superseded");
      expect(state.view).toEqual(view);
    });
  });

  it("reset returns the store to its initial shape", () => {
    useRoomStore.getState().applyServerMessage({ type: "state", view: makeView() });
    useRoomStore.getState().reset();
    const state = useRoomStore.getState();
    expect(state.view).toBeNull();
    expect(state.status).toBe("connecting");
    expect(state.seatId).toBeNull();
    expect(state.refusalReason).toBeNull();
  });
});
