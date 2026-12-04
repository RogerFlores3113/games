import { create } from "zustand";
import type { RefusalReason, RoomView, ServerMessage } from "@games/schema";

/**
 * A thin cache of the last server-pushed view — the server is authoritative
 * and this store must never compute or patch room state locally. Every
 * field is either the most recent `RoomView` broadcast, or connection
 * bookkeeping about how we got there.
 */
export type RoomConnectionStatus =
  | "connecting"
  | "joining"
  | "seated"
  | "refused"
  | "superseded"
  /** D-05: a view has already been received and the socket dropped
   * non-terminally (network blip, half-open pong timeout, zombie-sweep
   * close). `view` is kept as-is for display only — it is never acted on —
   * so the player sees the last known table with a "Reconnecting…" banner
   * instead of dropping back to the full-screen "Connecting…" page.
   * Cleared by the next `joined`/`state` frame, same as "joining". */
  | "reconnecting"
  /** WR-01: the server garbage-collected the room and closed the socket
   * with `ROOM_ABANDONED_CLOSE_CODE`. Terminal — no reconnect. */
  | "abandoned"
  /** WR-05: the server answered our `join` with an `error` frame (e.g. a
   * stored name or token it rejects). Terminal for this attempt — the room
   * flow falls back to the join form rather than retrying the same frame. */
  | "join_failed";

export interface RoomStoreState {
  view: RoomView | null;
  status: RoomConnectionStatus;
  refusalReason: RefusalReason | null;
  seatId: string | null;
  /** WR-05: the error code that failed the last join, if any. */
  joinError: RefusalReason | null;
  /** Owner request (2026-09-18): set from the `room_closed` frame the host's
   * `delete_room` sends every connection just before the SAME
   * `ROOM_ABANDONED_CLOSE_CODE` terminal close idle GC uses (room-do.ts's
   * `#abandonRoom`). Lets the "abandoned" UI branch distinguish "closed by
   * the host" copy from "closed for sitting idle" without a second terminal
   * status — the underlying disconnect/cleanup is identical either way. */
  closeReason: "host_deleted" | null;
  /** Panel r1 (realtime #1): the last `error` frame that arrived while
   * seated, i.e. the server refusing one of this seat's in-game actions.
   * Purely informational: it never touches `view` or `status`. A board may
   * read it to tell the player their move was not accepted; a board that
   * ignores it behaves exactly as before. */
  actionError: ActionErrorRecord | null;
  /** Changes whenever `view` is replaced by a fresh join answer: a
   * `joined` frame, or a `state` frame that arrives while the status was
   * not "seated" (i.e. the first view after a real reconnect). It does NOT
   * change for an ordinary live `state` frame, nor across a resume "verify"
   * (room-socket.ts), which flips the status to "reconnecting" for one round
   * trip on a socket that never closed and is settled back to "seated"
   * before the next frame is applied. Boards that animate or sound live
   * transitions reset their baselines on a change here (D-29: a resync is
   * never replayed), instead of on every "reconnecting" flip. Purely
   * informational; Expedition does not read it. */
  resyncEpoch: number;
}

export interface ActionErrorRecord {
  /** Increases with every recorded error (never reset), so a repeat of the
   * same code is still a new event. */
  seq: number;
  code: RefusalReason;
  /** The game's own closed refusal code, when the server sent one. */
  gameErrorCode: string | null;
}

/** Module-level so `reset()` never rewinds it: a board compares sequence
 * numbers to tell a new error from one it already handled. */
let actionErrorSeq = 0;

/** Module-level for the same reason: `resyncEpoch` only ever moves forward
 * between resets, so a board can compare it by identity. */
let resyncEpochSeq = 0;

export interface RoomStoreActions {
  /** Applies one inbound `ServerMessage` to the store. This is the ONLY
   * way room state changes — there is no client-side derivation. */
  applyServerMessage: (message: ServerMessage) => void;
  /** Connection-lifecycle bookkeeping the socket layer drives directly
   * (e.g. "connecting" while the transport opens, "joining" once the
   * `join` frame has been sent but no reply has arrived yet). */
  setStatus: (status: RoomConnectionStatus) => void;
  /** Returns the store to its pre-connection shape — used when a fresh
   * connection attempt starts from scratch (e.g. a new room code). */
  reset: () => void;
}

const initialState: RoomStoreState = {
  view: null,
  status: "connecting",
  refusalReason: null,
  seatId: null,
  joinError: null,
  closeReason: null,
  actionError: null,
  resyncEpoch: 0,
};

export const useRoomStore = create<RoomStoreState & RoomStoreActions>((set, get) => ({
  ...initialState,

  applyServerMessage: (message) => {
    switch (message.type) {
      case "joined":
        resyncEpochSeq += 1;
        set({
          view: message.view,
          seatId: message.seatId,
          status: "seated",
          refusalReason: null,
          joinError: null,
          resyncEpoch: resyncEpochSeq,
        });
        return;
      case "state":
        if (get().status !== "seated") {
          resyncEpochSeq += 1;
          set({ view: message.view, status: "seated", resyncEpoch: resyncEpochSeq });
          return;
        }
        set({ view: message.view, status: "seated" });
        return;
      case "refused":
        // A refused arrival must not be left rendering stale seats.
        set({ view: null, status: "refused", refusalReason: message.reason });
        return;
      case "superseded":
        set({ status: "superseded" });
        return;
      case "room_closed":
        // The terminal `abandoned` status itself is set by the socket
        // layer's `onClose` when the paired `ROOM_ABANDONED_CLOSE_CODE`
        // close arrives right after this frame — this only records WHY, so
        // the "abandoned" UI branch can show host-deletion copy instead of
        // the generic idle-GC copy.
        set({ closeReason: message.reason });
        return;
      case "error":
        // WR-05: while joining OR reconnecting, the only frame we have sent
        // on this fresh socket is `join` — an error here means the join
        // itself was rejected. Dropping it left the page on
        // "Connecting…"/"Reconnecting…" forever, replaying the same bad
        // frame on every reconnect.
        if (get().status === "joining" || get().status === "reconnecting") {
          set({ view: null, status: "join_failed", joinError: message.code });
          return;
        }
        // Otherwise a non-fatal protocol error (e.g. `not_host` from an
        // unauthorized action attempt) — the server's own state broadcast is
        // still the source of truth, so this deliberately does not mutate
        // `view`. Panel r1: once seated it is recorded as `actionError`
        // (view and status untouched) so a board can say the move failed.
        if (get().status === "seated") {
          actionErrorSeq += 1;
          set({
            actionError: {
              seq: actionErrorSeq,
              code: message.code,
              gameErrorCode: message.gameError?.code ?? null,
            },
          });
        }
        return;
      default:
        return;
    }
  },

  setStatus: (status) => set({ status }),

  reset: () => set(initialState),
}));
