"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { HanabiView } from "@games/rules";
import type { ActionErrorRecord } from "../../lib/room-store";
import {
  ACTION_NOTICE_MS,
  CARD_REJECT_MS,
  PENDING_ACTION_TIMEOUT_MS,
  actionAfterReconnectText,
  actionConnectionLostText,
  actionRejectedText,
  actionTimedOutText,
  isPendingActionConfirmed,
  type PendingAction,
} from "../../lib/hanabi-pending-action";

export interface ActionNotice {
  /** Changes on every new notice, so a repeated line still re-announces. */
  id: number;
  text: string;
}

export interface UsePendingActionOptions {
  game: HanabiView | null;
  reconnecting: boolean;
  ended: boolean;
  /** The last action-level `error` frame the server sent this seat (see
   * room-store's `actionError`). */
  actionError: ActionErrorRecord | null;
  /** Called when a move is given up on (refused, timed out, connection
   * dropped), so the caller can forget any drop-point bookkeeping. */
  onRejected?: (pending: PendingAction) => void;
}

export interface UsePendingActionResult {
  pending: PendingAction | null;
  /** A card that has just been handed back to the hand (plays a short
   * shake as it slides home). */
  returningCardId: string | null;
  notice: ActionNotice | null;
  begin: (pending: PendingAction) => void;
  dismissNotice: () => void;
}

/**
 * Panel r1 (motion #1 / realtime #1): the viewer's own in-flight play,
 * discard or clue. Server-authoritative throughout: a move is "confirmed"
 * only when a server view's history shows it, and "given up" when the
 * server refuses it, no confirming view arrives in time, or the connection
 * drops. Nothing is queued or resent (D-06); a lost move is only made
 * visible: its card returns to the hand and a one-line notice says why. A
 * move in flight when the connection dropped is re-checked against the
 * first fresh view after the reconnect, and the notice says whether it went
 * through.
 */
export function usePendingAction({
  game,
  reconnecting,
  ended,
  actionError,
  onRejected,
}: UsePendingActionOptions): UsePendingActionResult {
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [returningCardId, setReturningCardId] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);

  const pendingRef = useRef<PendingAction | null>(null);
  const unconfirmedRef = useRef<PendingAction | null>(null);
  const noticeIdRef = useRef(0);
  // Errors recorded before this board mounted are not ours to show.
  const lastErrorSeqRef = useRef(actionError?.seq ?? 0);
  const onRejectedRef = useRef(onRejected);
  useEffect(() => {
    onRejectedRef.current = onRejected;
  }, [onRejected]);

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

  const showNotice = useCallback((text: string) => {
    noticeIdRef.current += 1;
    setNotice({ id: noticeIdRef.current, text });
    clearTimer(noticeTimerRef);
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice(null);
    }, ACTION_NOTICE_MS);
  }, []);

  const dismissNotice = useCallback(() => {
    clearTimer(noticeTimerRef);
    setNotice(null);
  }, []);

  const settle = useCallback(() => {
    pendingRef.current = null;
    setPending(null);
    clearTimer(timeoutTimerRef);
  }, []);

  const reject = useCallback(
    (given: PendingAction, text: string) => {
      settle();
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

  const begin = useCallback(
    (next: PendingAction) => {
      pendingRef.current = next;
      setPending(next);
      clearTimer(noticeTimerRef);
      setNotice(null);
      clearTimer(timeoutTimerRef);
      timeoutTimerRef.current = setTimeout(() => {
        timeoutTimerRef.current = null;
        if (pendingRef.current === next) reject(next, actionTimedOutText(next.kind));
      }, PENDING_ACTION_TIMEOUT_MS);
    },
    [reject],
  );

  // Confirmation, and the connection-drop path.
  useEffect(() => {
    if (game === null) return;
    const current = pendingRef.current;
    if (reconnecting) {
      if (current !== null) {
        unconfirmedRef.current = current;
        reject(current, actionConnectionLostText(current.kind));
      }
      return;
    }
    const unconfirmed = unconfirmedRef.current;
    if (unconfirmed !== null) {
      unconfirmedRef.current = null;
      showNotice(actionAfterReconnectText(unconfirmed.kind, isPendingActionConfirmed(unconfirmed, game)));
    }
    if (current !== null && isPendingActionConfirmed(current, game)) settle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, reconnecting]);

  useEffect(() => {
    if (ended && pendingRef.current !== null) settle();
  }, [ended, settle]);

  // A server refusal. Error frames carry no request id, so one arriving
  // while a move is in flight is taken as that move's answer.
  useEffect(() => {
    if (actionError === null || actionError.seq <= lastErrorSeqRef.current) return;
    lastErrorSeqRef.current = actionError.seq;
    const current = pendingRef.current;
    if (current !== null) {
      reject(current, actionRejectedText(current.kind, actionError.gameErrorCode));
    } else if (actionError.gameErrorCode !== null) {
      showNotice(actionRejectedText(null, actionError.gameErrorCode));
    }
  }, [actionError, reject, showNotice]);

  return { pending, returningCardId, notice, begin, dismissNotice };
}
