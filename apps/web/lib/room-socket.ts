"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { nanoid } from "nanoid";
import usePartySocket from "partysocket/react";
import type { PartySocket } from "partysocket";
import {
  HEARTBEAT_PING,
  HEARTBEAT_PONG,
  ROOM_ABANDONED_CLOSE_CODE,
  ServerMessageSchema,
  SUPERSEDED_CLOSE_CODE,
  type DisplayName,
} from "@games/schema";
import { clearSeatToken, readJoinSeatToken, writeSeatToken } from "./seat-token";
import { readPendingGame } from "./pending-room";
import { isTerminalCloseCode } from "./close-codes";
import {
  cappedRetryAction,
  isPongOverdue,
  manualRetryAction,
  resolveClientHeartbeatTiming,
  resumeAction,
  verifyAfterMsFor,
} from "./heartbeat";
import { useRoomStore } from "./room-store";
import { useDevStore } from "./dev/dev-store";
import { resolveReconnectCapMs } from "./reconnecting-banner";

/**
 * Default matches `wrangler dev`'s local port (see `.env.example`). Plan 11
 * fills in the production `*.workers.dev` host at deploy time.
 */
const WORKER_HOST = process.env.NEXT_PUBLIC_WORKER_HOST ?? "localhost:8787";

// D-15: test-only override (literal property access so Next inlines each
// read). Unset in production, so this always resolves to the real
// HEARTBEAT_INTERVAL_MS/HEARTBEAT_PONG_TIMEOUT_MS constants there.
const HEARTBEAT_TIMING = resolveClientHeartbeatTiming(
  process.env.NEXT_PUBLIC_HEARTBEAT_INTERVAL_MS,
  process.env.NEXT_PUBLIC_HEARTBEAT_PONG_TIMEOUT_MS,
);

// Same D-15 pattern: a test-only override of an opted-in game's reconnect
// ceiling (see resolveReconnectCapMs). Unset in production.
const RECONNECT_CAP_OVERRIDE_MS = process.env.NEXT_PUBLIC_RECONNECT_CAP_MS;

export interface UseRoomSocketOptions {
  code: string;
  displayName: DisplayName | string;
  /** Opt-in (per game, from `CONNECTION_PROFILES`): the longest wait
   * between reconnect attempts. Unset keeps partysocket's own 30s ceiling.
   * Read through a ref, so it may change (once the room's game is known)
   * without replacing the live socket. See `cappedRetryAction`. */
  reconnectCapMs?: number;
  /** Opt-in: after a tab wakes from a gap of a whole missed heartbeat cycle
   * on a still-OPEN socket, show the view as "reconnecting" (input off)
   * until any frame proves the socket alive. See `resumeAction`'s
   * `"verify"`. Read through a ref, like `reconnectCapMs`. */
  verifyOnResume?: boolean;
}

export interface RoomSocketHandle {
  socket: PartySocket;
  /** D-11: "Use this tab" entry point. Resets the stop-reconnecting latch
   * and reconnects with the same stored seat token — the ONLY place outside
   * the `[code]` reset effect that clears the latch. Every automatic
   * reconnect trigger (visibility, online, heartbeat pong timeout) checks
   * the latch first, so two tabs can never ping-pong each other
   * automatically; only this explicit user action can. */
  reclaimSeat: () => void;
  /** The reconnecting banner's "Try now": redial at once instead of waiting
   * out the backoff. Respects the latch (never clears it, unlike
   * `reclaimSeat`), and queues nothing (D-06). See `manualRetryAction`. */
  retryNow: () => void;
}

/**
 * Opens the `partysocket` connection to the Worker's RoomDO and keeps
 * `room-store.ts` in sync with every inbound frame. Retry/backoff timing
 * entirely stays inside `partysocket` itself (RESEARCH.md § Don't
 * Hand-Roll) — this hook never implements its own retry loop. It only adds
 * force-reconnect TRIGGERS on top: a raw-literal heartbeat with pong
 * timeout (D-02), immediate reconnect on tab resume or network return
 * (D-01), the player's own "Try now", and (opt-in) a timer that stops any
 * one backoff wait from running past `reconnectCapMs`.
 */
export function useRoomSocket({
  code,
  displayName,
  reconnectCapMs,
  verifyOnResume = false,
}: UseRoomSocketOptions): RoomSocketHandle {
  const effectiveCapMs = resolveReconnectCapMs(reconnectCapMs, RECONNECT_CAP_OVERRIDE_MS);
  const reconnectCapMsRef = useRef(effectiveCapMs);
  reconnectCapMsRef.current = effectiveCapMs;
  const verifyOnResumeRef = useRef(verifyOnResume);
  verifyOnResumeRef.current = verifyOnResume;
  // True from a resume `"verify"` until the next inbound frame (or a close/
  // open, which settles the question its own way).
  const verifyingRef = useRef(false);
  const capTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The current render's `cappedRetry` (declared below, once `socket`
  // exists), so a cap timer armed by one socket instance always acts on
  // whichever instance is live when it fires.
  const cappedRetryRef = useRef<() => void>(() => {});

  function clearCapTimer() {
    if (capTimerRef.current !== null) {
      clearTimeout(capTimerRef.current);
      capTimerRef.current = null;
    }
  }

  function armCapTimer() {
    const capMs = reconnectCapMsRef.current;
    if (capMs === undefined || stopReconnectingRef.current) {
      return;
    }
    clearCapTimer();
    capTimerRef.current = setTimeout(() => {
      capTimerRef.current = null;
      cappedRetryRef.current();
    }, capMs);
  }
  const applyServerMessage = useRoomStore((state) => state.applyServerMessage);
  const setStatus = useRoomStore((state) => state.setStatus);
  // Flipped true on `refused`/`superseded` so partysocket's own
  // reconnection logic stops trying — otherwise it would keep retrying
  // against a newer tab (D-08) or a room that has already refused us. Also
  // checked by every D-01/D-02 automatic reconnect trigger (D-11).
  const stopReconnectingRef = useRef(false);
  // D-02: updated on EVERY inbound frame (including the raw pong) and on
  // every `open`, so a stale value alone proves the socket is dead.
  const lastHeardAtRef = useRef(0);
  // WR-04 (review): true from the moment `onOpen` sends `join` on a socket
  // until that join is answered (`joined`/`refused`/`error`). Error frames
  // carry no request correlation, so only an error arriving in this window
  // may be read as a rejected join; any later one is a non-fatal protocol
  // error and must never bounce a reconnecting player back to the join form.
  const joinReplyPendingRef = useRef(false);
  const pingSentAtRef = useRef<number | null>(null);
  const pongCheckTimeoutsRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  // D-01: partysocket's `reconnect()` is silently ignored while the socket
  // is waiting out a backoff delay (`_connect()` bails on its internal
  // connect lock, held for the whole wait), so after a long drop a resume
  // could not reconnect until the next scheduled retry — up to 30s later.
  // A resume that needs a reconnect on a non-OPEN socket instead bumps this
  // generation, which changes `query` and makes usePartySocket close the
  // old instance (cancelling its pending retry) and open a fresh one with
  // no delay. `connectionId` keeps the partyserver connection id stable
  // across that swap, exactly as an ordinary partysocket reconnect does.
  const [socketGeneration, setSocketGeneration] = useState(0);
  const [connectionId] = useState(() => nanoid());
  // Join idempotency key (JoinMessage.joinId): minted once per page and
  // replayed on every automatic reconnect, so a join whose `joined` reply
  // was lost to a drop reclaims the seat it created instead of taking a
  // second one.
  const [joinId] = useState(() => nanoid());
  const replacementRequestedForRef = useRef<PartySocket | null>(null);

  const socket = usePartySocket({
    host: WORKER_HOST,
    party: "room",
    room: code,
    id: connectionId,
    query: socketGeneration === 0 ? undefined : { resume: String(socketGeneration) },
    minReconnectionDelay: 1000,
    maxReconnectionDelay: 30000,
    reconnectionDelayGrowFactor: 1.5,
    // D-06: nothing sent while disconnected is queued or replayed on the
    // new socket. A click that races a drop is dropped, never resurrected
    // ahead of the fresh `join`; the actionId dedup (Phase 4) already
    // covers a send that did reach the server before the drop.
    maxEnqueuedMessages: 0,
    shouldReconnectOnClose: (event) => !stopReconnectingRef.current && !isTerminalCloseCode(event.code),
    onClose: (event) => {
      verifyingRef.current = false;
      clearCapTimer();
      if (event.code === ROOM_ABANDONED_CLOSE_CODE) {
        // WR-01: the room was garbage-collected. Its seat token is dead, and
        // reconnecting would only create a fresh empty lobby.
        stopReconnectingRef.current = true;
        clearSeatToken(code);
        setStatus("abandoned");
        return;
      }
      if (event.code === SUPERSEDED_CLOSE_CODE) {
        // WR-03 (review): latch from the close code itself, not only from
        // the parsed `superseded` frame. If that frame is dropped (e.g. a
        // schema skew across a deploy fails safeParse), this tab would
        // otherwise sit "seated" on a CLOSED socket with no latch, and the
        // next visibility/online event would auto-reclaim the seat — the
        // automatic two-tab ping-pong D-11 forbids.
        stopReconnectingRef.current = true;
        setStatus("superseded");
        return;
      }
      // D-05: a non-terminal close (network blip, pong-timeout force
      // reconnect, zombie-sweep close) while not latched keeps the last
      // view visible with a "reconnecting" banner rather than dropping back
      // to the full-screen "Connecting…" page — but only once a view has
      // actually been received. Terminal statuses (superseded/abandoned/
      // refused/join_failed) are never overwritten here.
      if (stopReconnectingRef.current || isTerminalCloseCode(event.code)) {
        return;
      }
      const current = useRoomStore.getState();
      if (
        current.status === "seated" ||
        current.status === "joining" ||
        current.status === "reconnecting" ||
        current.status === "connecting"
      ) {
        setStatus(current.view !== null ? "reconnecting" : "connecting");
      }
      armCapTimer();
    },
    onOpen: () => {
      lastHeardAtRef.current = Date.now();
      pingSentAtRef.current = null;
      verifyingRef.current = false;
      clearCapTimer();
      // D-05: keep the "reconnecting" banner over the last view until a
      // fresh `joined`/`state` frame actually arrives, rather than flashing
      // back to "joining" (which would drop the board in RoomClient).
      if (useRoomStore.getState().status !== "reconnecting") {
        setStatus("joining");
      }
      // One code path for first join AND every automatic reconnect — the
      // seat token is re-read and replayed on every `open`, never only on
      // mount (D-05, RT-03 groundwork). Byte-identical to a fresh join
      // (D-13) — reconnect never gets a separate frame shape. `gameId` rides
      // this same join like `seatToken`/`joinId` (D-01/D-02): the server
      // honours it only on the room's very first join, so replaying it on
      // every reconnect is harmless — a later join or a reclaim ignores it.
      joinReplyPendingRef.current = true;
      socket.send(
        JSON.stringify({
          type: "join",
          displayName,
          // WR-05: a malformed stored token is dropped, not replayed into a
          // join the server must reject.
          seatToken: readJoinSeatToken(code),
          joinId,
          gameId: readPendingGame(code),
        }),
      );
    },
    onMessage: (event) => {
      // D-02: any inbound frame, including the raw HEARTBEAT_PONG, proves
      // the socket is alive — recorded before attempting to parse it.
      lastHeardAtRef.current = Date.now();

      if (verifyingRef.current) {
        // A resume `"verify"` is answered: the socket that sat open through
        // the sleep is alive after all, so the view it holds is current.
        // Only a status the verify itself set is undone; a close, an open
        // or a fresh `joined`/`state` would already have moved it on.
        verifyingRef.current = false;
        if (useRoomStore.getState().status === "reconnecting" && !joinReplyPendingRef.current) {
          setStatus("seated");
        }
      }

      if (event.data === HEARTBEAT_PONG) {
        // The pong is a raw literal answered by the runtime's
        // setWebSocketAutoResponse (D-02/D-13) — it never reaches
        // ServerMessageSchema and carries no state.
        return;
      }

      let raw: unknown;
      try {
        raw = JSON.parse(typeof event.data === "string" ? event.data : "");
      } catch {
        // A skewed deploy or garbled frame degrades to "ignore it," never
        // a crashed tab (T-1-03).
        return;
      }

      const result = ServerMessageSchema.safeParse(raw);
      if (!result.success) {
        return;
      }
      const message = result.data;

      if (message.type === "dev_state" || message.type === "dev_result") {
        useDevStore.getState().receive(message);
        return;
      }

      if (message.type === "error" && !joinReplyPendingRef.current) {
        // WR-04: not an answer to our `join` (see joinReplyPendingRef). The
        // store would otherwise treat it as a failed join while the status
        // is still "joining"/"reconnecting", so it is dropped then. Panel
        // r1: once seated it is passed on, and the store only records it as
        // `actionError` (view and status untouched) for a board to show.
        if (useRoomStore.getState().status === "seated") applyServerMessage(message);
        return;
      }
      if (message.type === "joined" || message.type === "refused" || message.type === "error") {
        joinReplyPendingRef.current = false;
      }
      if (message.type === "joined") {
        writeSeatToken(code, message.seatToken);
      }
      if (message.type === "refused" || message.type === "superseded") {
        stopReconnectingRef.current = true;
      }
      if (
        message.type === "error" &&
        (useRoomStore.getState().status === "joining" || useRoomStore.getState().status === "reconnecting")
      ) {
        // WR-05: the server rejected our `join` itself. Replaying the same
        // frame on every reconnect can never succeed — the room flow falls
        // back to the join form instead (see RoomClient).
        stopReconnectingRef.current = true;
      }

      applyServerMessage(message);
    },
  });

  // D-02: sends the raw ping literal (never JSON.stringify'd — the runtime's
  // setWebSocketAutoResponse compares byte-for-byte) and arms a pong-timeout
  // check. Declared as a plain function (not useCallback) since it closes
  // over refs only and is only ever called from effects/handlers below.
  const sendPing = useCallback(() => {
    if (stopReconnectingRef.current || socket.readyState !== 1 /* OPEN */) {
      return;
    }
    socket.send(HEARTBEAT_PING);
    const pingSentAt = Date.now();
    pingSentAtRef.current = pingSentAt;
    const timeoutId = setTimeout(() => {
      pongCheckTimeoutsRef.current.delete(timeoutId);
      if (stopReconnectingRef.current) {
        return;
      }
      if (
        isPongOverdue({
          pingSentAt,
          lastHeardAt: lastHeardAtRef.current,
          now: Date.now(),
          pongTimeoutMs: HEARTBEAT_TIMING.pongTimeoutMs,
        })
      ) {
        socket.reconnect();
      }
    }, HEARTBEAT_TIMING.pongTimeoutMs);
    pongCheckTimeoutsRef.current.add(timeoutId);
  }, [socket]);

  useEffect(() => {
    // A fresh room code (or unmount) means this connection attempt is
    // starting over — reset the "stop reconnecting" latch so a later,
    // different room can reconnect normally.
    stopReconnectingRef.current = false;
  }, [code]);

  useEffect(() => {
    // D-02: the heartbeat keeps running regardless of tab visibility — a
    // deliberate choice (Claude's discretion) so an alt-tabbed desktop
    // player stays "Connected" for teammates rather than flipping to
    // "disconnected" purely from being backgrounded. The server's
    // SOCKET_STALE_MS threshold already absorbs Chrome's ~60s hidden-tab
    // timer throttle; D-01's resume handling below is what actually matters
    // for a phone that was truly suspended.
    const intervalId = setInterval(sendPing, HEARTBEAT_TIMING.intervalMs);
    return () => clearInterval(intervalId);
  }, [sendPing]);

  // Redial now. Shared by the resume path, the player's "Try now" and the
  // opt-in reconnect cap; each caller decides WHETHER first (pure functions
  // in heartbeat.ts), this only decides HOW.
  const forceReconnect = useCallback(() => {
    if (socket.readyState === 1 /* OPEN */) {
      // A stale-but-OPEN socket has no pending backoff, so partysocket's
      // own reconnect() closes and redials immediately.
      socket.reconnect();
    } else if (replacementRequestedForRef.current !== socket) {
      // CLOSED/CLOSING: partysocket is mid-backoff and would ignore
      // reconnect() (see socketGeneration). Guarded per instance so an
      // `online` + `visibilitychange` burst swaps the socket only once.
      replacementRequestedForRef.current = socket;
      setSocketGeneration((generation) => generation + 1);
    }
  }, [socket]);

  cappedRetryRef.current = () => {
    if (cappedRetryAction({ latched: stopReconnectingRef.current, readyState: socket.readyState }) === "reconnect") {
      forceReconnect();
    }
  };

  useEffect(() => clearCapTimer, []);

  useEffect(() => {
    // D-01: force-reconnect immediately on tab resume or network return,
    // rather than waiting out partysocket's own backoff (up to 30s).
    function handleResume() {
      const action = resumeAction({
        latched: stopReconnectingRef.current,
        readyState: socket.readyState,
        lastHeardAt: lastHeardAtRef.current,
        now: Date.now(),
        timing: HEARTBEAT_TIMING,
        verifyAfterMs: verifyOnResumeRef.current ? verifyAfterMsFor(HEARTBEAT_TIMING) : undefined,
      });
      if (action === "reconnect") {
        forceReconnect();
      } else if (action === "verify") {
        // The socket sat OPEN through a sleep long enough to miss a whole
        // heartbeat; until a frame proves it alive, the view it holds may be
        // stale. "reconnecting" keeps that view on screen but turns input
        // off through the existing plumbing, so nothing is sent against it
        // (D-06). The next inbound frame undoes it (onMessage); a dead
        // socket instead hits the pong timeout and reconnects as usual.
        if (useRoomStore.getState().status === "seated") {
          verifyingRef.current = true;
          setStatus("reconnecting");
        }
        sendPing();
      } else if (action === "ping") {
        sendPing();
      }
    }

    function handleVisibilityChange() {
      if (typeof document === "undefined" || document.visibilityState !== "visible") {
        return;
      }
      handleResume();
    }

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("online", handleResume);
    }
    return () => {
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleResume);
      }
    };
  }, [socket, sendPing, forceReconnect, setStatus]);

  useEffect(() => {
    const pending = pongCheckTimeoutsRef.current;
    return () => {
      for (const id of pending) {
        clearTimeout(id);
      }
      pending.clear();
    };
  }, []);

  const reclaimSeat = useCallback(() => {
    // D-11: the ONLY place outside the `[code]` reset effect that clears
    // the latch. The seat token is replayed by the unchanged onOpen join.
    stopReconnectingRef.current = false;
    setStatus(useRoomStore.getState().view !== null ? "reconnecting" : "connecting");
    socket.reconnect();
  }, [socket, setStatus]);

  const retryNow = useCallback(() => {
    const action = manualRetryAction({
      latched: stopReconnectingRef.current,
      readyState: socket.readyState,
      joinReplyPending: joinReplyPendingRef.current,
    });
    if (action === "reconnect") {
      forceReconnect();
    }
  }, [socket, forceReconnect]);

  return { socket, reclaimSeat, retryNow };
}
