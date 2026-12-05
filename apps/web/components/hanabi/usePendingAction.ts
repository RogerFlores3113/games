"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { HanabiView } from "@games/rules";
import type { ActionErrorRecord } from "../../lib/room-store";
import {
  ACTION_NOTICE_MS,
  CARD_REJECT_MS,
  PENDING_ACTION_GIVE_UP_MS,
  PENDING_ACTION_TIMEOUT_MS,
  STILL_SENDING_TEXT,
  actionConnectionLostText,
  actionLateConfirmedText,
  actionRejectedText,
  actionStalledText,
  actionTimedOutText,
  classifyActionError,
  isPendingActionConfirmed,
  resolvePendingOnView,
  type ActionRequestType,
  type PendingAction,
} from "../../lib/hanabi-pending-action";

export interface ActionNotice {
  /** Changes on every new notice, so a repeated line still re-announces. */
  id: number;
  text: string;
}

export interface UsePendingActionOptions {
  game: HanabiView | null;
  /** The raw reconnecting flag: true from the first instant of a drop or a
   * resume "verify". While it is true the move is held, never decided. */
  reconnecting: boolean;
  /** The 400ms-delayed flag the banner uses: only a reconnect long enough
   * to show the banner also says the move is being checked. */
  showReconnecting?: boolean;
  /** room-store's `resyncEpoch`: a change marks the first view after a
   * real reconnect, which decides a held move either way. */
  resyncEpoch?: number;
  ended: boolean;
  /** The last action-level `error` frame the server sent this seat (see
   * room-store's `actionError`). */
  actionError: ActionErrorRecord | null;
  /** The type of the last request the board actually sent (HanabiBoard's
   * `act`). An error frame is pinned on the move in flight only when that
   * move was the last thing sent. */
  lastSentTypeRef?: { readonly current: ActionRequestType | null };
  /** Called when a move is given up on (refused, timed out, lost across a
   * reconnect), so the caller can forget any drop-point bookkeeping. */
  onRejected?: (pending: PendingAction) => void;
  /** Called once at the timeout, while the card is still held: the board
   * redials the socket (`retryNow`), and the first fresh view decides. */
  onStalled?: () => void;
}

export interface UsePendingActionResult {
  pending: PendingAction | null;
  /** A card that has just been handed back to the hand (plays a short
   * shake as it slides home). */
  returningCardId: string | null;
  notice: ActionNotice | null;
  begin: (pending: PendingAction) => void;
  dismissNotice: () => void;
  /** A second play/discard/clue was dropped while one is in flight (D-06:
   * nothing is queued): say so instead of doing nothing visible. */
  nudgeStillSending: () => void;
  /** True while a move is in flight, read from the ref (not render state),
   * so two presses in one tick can never both begin a move. */
  isInFlight: () => boolean;
}

/**
 * Panel r1/r2 (motion #1, realtime #1-#4): the viewer's own in-flight play,
 * discard or clue. Server-authoritative throughout: a move is "confirmed"
 * only when a server view's history shows it. Nothing is queued or resent
 * (D-06); a lost move is only made visible: its card returns to the hand and
 * a one-line notice says why.
 *
 * - Refused: an error frame with a Hanabi rules code, when this move was the
 *   last request sent (`classifyActionError`). A refused reorder/regroup is
 *   never pinned on the move and shows nothing.
 * - Connection drop or resume "verify": the card stays held and the wait is
 *   paused. The first view after a real reconnect (`resyncEpoch` moved)
 *   decides it; a verify that ends with no resync just resumes the wait.
 * - Timeout: the card stays held, the player is told it is being checked,
 *   and `onStalled` redials the socket. Only if no reconnect follows and
 *   nothing confirms the move is it given up.
 * - A move given up on is still watched: if a later view shows it landed,
 *   the notice says it went through.
 */
export function usePendingAction({
  game,
  reconnecting,
  showReconnecting = false,
  resyncEpoch = 0,
  ended,
  actionError,
  lastSentTypeRef,
  onRejected,
  onStalled,
}: UsePendingActionOptions): UsePendingActionResult {
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [returningCardId, setReturningCardId] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);

  const pendingRef = useRef<PendingAction | null>(null);
  /** The timeout already fired for the move in flight (it is being checked). */
  const stalledRef = useRef(false);
  /** The wait is paused while the connection is being re-established. */
  const pausedRef = useRef(false);
  /** A move given up on that a later view may still show landed. */
  const givenUpRef = useRef<PendingAction | null>(null);
  const epochRef = useRef(resyncEpoch);
  const noticeIdRef = useRef(0);
  // Errors recorded before this board mounted are not ours to show.
  const lastErrorSeqRef = useRef(actionError?.seq ?? 0);
  const onRejectedRef = useRef(onRejected);
  const onStalledRef = useRef(onStalled);
  useEffect(() => {
    onRejectedRef.current = onRejected;
    onStalledRef.current = onStalled;
  }, [onRejected, onStalled]);

  const timeoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearTimer(ref: { current: ReturnType<typeof setTimeout> | null }): void {
    if (ref.current !== null) {
      clearTimeout(ref.current);
      ref.current = null;
    }
  }

  useEffect(
    () => () => {
      clearTimer(timeoutTimerRef);
      clearTimer(returnTimerRef);
      clearTimer(noticeTimerRef);
    },
    [],
  );

  const showNotice = useCallback((text: string, durationMs: number = ACTION_NOTICE_MS) => {
    noticeIdRef.current += 1;
    setNotice({ id: noticeIdRef.current, text });
    clearTimer(noticeTimerRef);
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice(null);
    }, durationMs);
  }, []);

  const dismissNotice = useCallback(() => {
    clearTimer(noticeTimerRef);
    setNotice(null);
  }, []);

  const settle = useCallback(() => {
    pendingRef.current = null;
    stalledRef.current = false;
    pausedRef.current = false;
    setPending(null);
    clearTimer(timeoutTimerRef);
  }, []);

  const reject = useCallback(
    (given: PendingAction, text: string, watchLate: boolean) => {
      settle();
      givenUpRef.current = watchLate ? given : null;
      onRejectedRef.current?.(given);
      if (given.cardId !== null) {
        setReturningCardId(given.cardId);
        clearTimer(returnTimerRef);
        returnTimerRef.current = setTimeout(() => {
          returnTimerRef.current = null;
          setReturningCardId(null);
        }, CARD_REJECT_MS);
      }
      showNotice(text);
    },
    [settle, showNotice],
  );

  // Two-stage wait: the timeout stalls the move (card held, redial asked
  // for); a second window with still no answer and no reconnect gives it up.
  const armWaitRef = useRef<(next: PendingAction) => void>(() => {});
  armWaitRef.current = (next: PendingAction) => {
    clearTimer(timeoutTimerRef);
    const stage = stalledRef.current ? "give-up" : "stall";
    timeoutTimerRef.current = setTimeout(
      () => {
        timeoutTimerRef.current = null;
        if (pendingRef.current !== next || pausedRef.current) return;
        if (stage === "stall") {
          stalledRef.current = true;
          showNotice(actionStalledText(next.kind), PENDING_ACTION_GIVE_UP_MS);
          onStalledRef.current?.();
          armWaitRef.current(next);
        } else {
          reject(next, actionTimedOutText(next.kind), true);
        }
      },
      stage === "stall" ? PENDING_ACTION_TIMEOUT_MS : PENDING_ACTION_GIVE_UP_MS,
    );
  };

  const begin = useCallback(
    (next: PendingAction) => {
      pendingRef.current = next;
      stalledRef.current = false;
      pausedRef.current = false;
      givenUpRef.current = null;
      setPending(next);
      clearTimer(noticeTimerRef);
      setNotice(null);
      armWaitRef.current(next);
    },
    [],
  );

  const nudgeStillSending = useCallback(() => {
    showNotice(STILL_SENDING_TEXT);
  }, [showNotice]);

  // Confirmation, the held-across-a-reconnect path, and late confirmation.
  useEffect(() => {
    if (game === null) return;
    const current = pendingRef.current;
    if (reconnecting) {
      // Hold the card where it is and stop the clock: the first view after
      // the room is seated again decides (a verify on a healthy socket just
      // resumes the wait below).
      if (current !== null && !pausedRef.current) {
        pausedRef.current = true;
        clearTimer(timeoutTimerRef);
      }
      return;
    }
    const resynced = epochRef.current !== resyncEpoch;
    epochRef.current = resyncEpoch;

    if (current !== null) {
      const resolution = resolvePendingOnView(current, game, { resynced, stalled: stalledRef.current });
      if (resolution.outcome === "confirmed") {
        settle();
        if (resolution.notice !== null) showNotice(resolution.notice);
      } else if (resolution.outcome === "lost") {
        reject(current, resolution.notice, false);
      } else if (pausedRef.current) {
        pausedRef.current = false;
        armWaitRef.current(current);
      }
      return;
    }

    const givenUp = givenUpRef.current;
    if (givenUp !== null) {
      if (isPendingActionConfirmed(givenUp, game)) {
        givenUpRef.current = null;
        showNotice(actionLateConfirmedText(givenUp.kind));
      } else if (resynced) {
        // A fresh, complete view without it: it never landed.
        givenUpRef.current = null;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, reconnecting, resyncEpoch]);

  // Only a reconnect long enough to raise the banner says so on the hand
  // too; a one-round-trip verify shows nothing, like the banner.
  useEffect(() => {
    const current = pendingRef.current;
    if (showReconnecting && current !== null) showNotice(actionConnectionLostText(current.kind));
  }, [showReconnecting, showNotice]);

  useEffect(() => {
    if (!ended) return;
    givenUpRef.current = null;
    if (pendingRef.current !== null) settle();
  }, [ended, settle]);

  // A server refusal. Error frames carry no request id; see
  // `classifyActionError` for how one is attributed.
  useEffect(() => {
    if (actionError === null || actionError.seq <= lastErrorSeqRef.current) return;
    lastErrorSeqRef.current = actionError.seq;
    const current = pendingRef.current;
    const decision = classifyActionError({
      hasPending: current !== null,
      lastSentType: lastSentTypeRef?.current ?? null,
      gameErrorCode: actionError.gameErrorCode,
    });
    if (decision === "reject" && current !== null) {
      reject(current, actionRejectedText(current.kind, actionError.gameErrorCode), true);
    } else if (decision === "notice") {
      givenUpRef.current = null;
      showNotice(actionRejectedText(null, actionError.gameErrorCode));
    }
  }, [actionError, reject, showNotice, lastSentTypeRef]);

  const isInFlight = useCallback(() => pendingRef.current !== null, []);

  return { pending, returningCardId, notice, begin, dismissNotice, nudgeStillSending, isInFlight };
}
