"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Settings } from "lucide-react";
import { PhotoCredit } from "../PhotoCredit";
import { TABLE_IMAGE_CREDIT } from "../../lib/image-credits";
import type { RoomView } from "@games/schema";
import { HanabiViewSchema } from "@games/schema/games/hanabi";
import type { Clue, HanabiView } from "@games/rules";
import { isSeatConnected, turnIndicatorText, turnSignText } from "../../lib/hanabi-board-logic";
import { clearNotesForRoom, pruneNotesForSeat } from "../../lib/hanabi-notes";
import { hintsVisibleForCard } from "../../lib/hanabi-hint-logic";
import { readKeepHintsPref, writeKeepHintsPref } from "../../lib/keep-hints-pref";
import { readTileColorPref, resolveTileColorCss, writeTileColorPref } from "../../lib/tile-color-pref";
import {
  CLUE_HIGHLIGHT_MS,
  disabledReasonFor,
  teammatesInTurnOrder,
  touchedCardIdsFromLatestClue,
  type ActionContext,
} from "../../lib/hanabi-visual-logic";
import { applyPendingOrder, dropZoneStatus } from "../../lib/hanabi-drag-logic";
import { groupedBySuitOrder } from "../../lib/hanabi-discard-drag-logic";
import { OwnHand, TeammateHand } from "./Hand";
import { Table } from "./Table";
import { EndOverlay } from "./EndOverlay";
import { useEndRevealDelay } from "../../lib/hanabi-end-reveal";
import { FlyToLayer } from "./FlyToLayer";
import { ReconnectingBanner } from "../ReconnectingBanner";
import { RECONNECTING_INDICATOR_DELAY_MS, useDelayedFlag } from "../../lib/reconnecting-banner";
import { SettingsModal } from "./SettingsModal";
import { CluePreviewContext, type CluePreview, type CluePreviewApi } from "./CluePopover";
import { useHanabiAudio } from "./useHanabiAudio";
import { useHandDrag } from "./useHandDrag";
import { useDiscardDrag } from "./useDiscardDrag";
import { useBoardZoom } from "./useBoardZoom";
import { usePendingAction } from "./usePendingAction";
import type { DropMeta } from "./useHandDrag";
import { SENDING_LABEL, pendingActionFor, type ActionRequestType } from "../../lib/hanabi-pending-action";
import { useRoomStore } from "../../lib/room-store";

export type HanabiActionRequest =
  | { type: "play"; cardId: string }
  | { type: "discard"; cardId: string }
  | { type: "clue"; targetSeatId: string; clue: Clue }
  | { type: "reorder"; cardIds: string[] }
  | { type: "reorderDiscard"; cardIds: string[] };

export interface HanabiBoardProps {
  view: RoomView;
  onAction: (request: HanabiActionRequest) => void;
  /** D-05: while true, the store's own socket is degraded and this last-
   * known view is display-only — every action control is disabled and the
   * `act()` wrapper below no-ops, so nothing is sent against a stale view. */
  reconnecting?: boolean;
  /** Owner request (2026-09-18), host-only: sends `delete_room`. Only ever
   * rendered (SettingsModal) when `view.youSeatId === view.hostSeatId` —
   * hiding the button is a UX nicety, not the security boundary; the worker
   * re-checks host on every `delete_room` regardless of what the UI shows. */
  onDeleteRoom?: () => void;
  /** Owner request (2026-09-18), host-only: sends `restart_lobby`. Same
   * "hiding is not the boundary" note as `onDeleteRoom` above. */
  onRestartLobby?: () => void;
  /** The reconnecting banner's "Try now": redials at once, queues nothing (D-06). */
  onRetryConnection?: () => void;
}


/**
 * D-01/D-02/D-14/D-20, UAT gap 16: the designed board orchestrator — a thin
 * layer that owns select-then-act state, which opponent tile's quick-clue
 * popover is open, the transient just-clued highlight, and lays out the
 * three bands (teammates / tableau / own hand + controls), rendering
 * EndOverlay over the still-visible board at game end.
 *
 * The one load-bearing rule this file must never violate (carried from the
 * interim board, D-15): a card in the viewer's own hand renders NO identity
 * signal. `OwnHandCard` (via `OwnHand` below) receives only `card.facts` —
 * never the card itself — so this orchestrator cannot pass along a suit or
 * rank for its own seat even by accident.
 */
export function HanabiBoard({
  view,
  onAction,
  reconnecting = false,
  onDeleteRoom,
  onRestartLobby,
  onRetryConnection,
}: HanabiBoardProps) {
  const isHost = view.youSeatId !== null && view.youSeatId === view.hostSeatId;
  // Parsed against the same strict wire schema the server's fail-closed gate
  // uses, so there is exactly one definition of "a valid HanabiView".
  // WR-04: a present-but-invalid game (e.g. worker/web deploy drift) is
  // surfaced — logged and shown as an error — never silently rendered as an
  // endless "Loading game…".
  const parsed = useMemo(
    () => (view.game == null ? null : HanabiViewSchema.safeParse(view.game)),
    [view.game],
  );
  const game: HanabiView | null = parsed?.success ? (view.game as HanabiView) : null;
  const schemaMismatch = parsed !== null && !parsed.success;
  useEffect(() => {
    if (parsed && !parsed.success) {
      console.error("HanabiView schema mismatch", parsed.error.issues);
    }
  }, [parsed]);

  // Changes only on a real resync (the first view after a reconnect), never
  // on a resume "verify" blip: the motion and sound baselines reset on it
  // (D-29), so a live move right after a verify still flies and sounds.
  const resyncEpoch = useRoomStore((state) => state.resyncEpoch);
  const audio = useHanabiAudio(game, reconnecting, resyncEpoch);
  // What the player SEES of a reconnect (banner, own seat label) waits out a
  // one-round-trip resume check; input is off from the first instant.
  const showReconnecting = useDelayedFlag(reconnecting, RECONNECTING_INDICATOR_DELAY_MS);
  // UAT gap 16: the id of the one opponent tile whose quick-clue popover is
  // open, or null — replaces the deleted CluePicker's clueTarget/clueValue/
  // previewClue selection state entirely (a tile click IS the target+value).
  const [clueOpenCardId, setClueOpenCardId] = useState<string | null>(null);
  // Panel round 1: the open popover's hovered/focused choice, as the set of
  // cards it would touch — read by every TeammateCard through context so
  // the preview reaches sibling tiles without new props through Hand.tsx.
  const [cluePreview, setCluePreview] = useState<CluePreview | null>(null);
  const cluePreviewApi = useMemo<CluePreviewApi>(
    () => ({ preview: cluePreview, setPreview: setCluePreview }),
    [cluePreview],
  );
  const [justCluedIds, setJustCluedIds] = useState<ReadonlySet<string>>(new Set());
  const prevHistoryLengthRef = useRef<number | null>(null);
  const clueClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // HINT-03/D-05, TILE-03/D-13: personal, client-side-only preferences.
  // Loaded in a mount effect (never the state initializer) so SSR and first
  // client render both show the documented defaults (keepHints off, slate
  // tile) before the real stored value is readable.
  const [keepHints, setKeepHints] = useState(false);
  // UAT gap 30 (overturns D-14): `null` means "no custom colour chosen
  // yet — use the default tint", not a preset id.
  const [tileColorHex, setTileColorHex] = useState<string | null>(null);
  // 06.2-13: gear-triggered settings modal open state — the modal is a
  // pure overlay, never an unmount of the board underneath it.
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    setKeepHints(readKeepHintsPref());
    setTileColorHex(readTileColorPref());
  }, []);

  function handleToggleKeepHints() {
    setKeepHints((prev) => {
      const next = !prev;
      writeKeepHintsPref(next);
      return next;
    });
  }

  function handleTileColorChange(hex: string) {
    setTileColorHex(hex);
    writeTileColorPref(hex);
  }
  const tileColorCss = resolveTileColorCss(tileColorHex);

  // Unmount-only cleanup for the highlight-clear timer.
  useEffect(
    () => () => {
      if (clueClearTimerRef.current !== null) clearTimeout(clueClearTimerRef.current);
    },
    [],
  );

  // D-14: highlight the cards touched by a clue that landed after mount —
  // never on mount/refresh (ref starts null, first run only records length).
  // CR-01: the clear timer lives in a ref and is NOT this effect's cleanup —
  // `game` is a new object on every server frame, so returning the timer as
  // cleanup let any frame inside the highlight window cancel the clear and
  // leave the highlight stuck on stale cards.
  useEffect(() => {
    const historyLength = game?.history.length ?? null;
    const prev = prevHistoryLengthRef.current;
    prevHistoryLengthRef.current = historyLength;
    if (prev === null || historyLength === null || !game || historyLength <= prev) return;
    const ids = touchedCardIdsFromLatestClue(game.history, prev);
    if (ids.length === 0) return;
    setJustCluedIds(new Set(ids));
    if (clueClearTimerRef.current !== null) clearTimeout(clueClearTimerRef.current);
    clueClearTimerRef.current = setTimeout(() => {
      clueClearTimerRef.current = null;
      setJustCluedIds(new Set());
    }, CLUE_HIGHLIGHT_MS);
  }, [game]);

  // UAT gap 16: the quick-clue popover closes on Escape, and on any pointer
  // click outside both the open tile and its own popover buttons — matched
  // via the shared `data-clue-tile` wrapper TeammateCard renders around
  // both, rather than this effect needing its own ref plumbing. A click ON
  // the still-open tile itself is deliberately left alone here (it hits this
  // same "inside" branch) — TeammateCard's own onClick handles the
  // close-on-second-click toggle.
  useEffect(() => {
    if (clueOpenCardId === null) return;
    function handlePointerDown(event: PointerEvent): void {
      const target = event.target as Element | null;
      if (target?.closest(`[data-clue-tile="${clueOpenCardId}"]`)) return;
      setClueOpenCardId(null);
    }
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") setClueOpenCardId(null);
    }
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [clueOpenCardId]);

  // D-04: private note lifecycle. An ended game clears every note for the
  // room; otherwise, prune notes for own-hand cards that have left the hand
  // (played/discarded) so a stale note never silently reappears on a
  // different card that later lands in the same slot — this also runs on
  // reconnect after a tab was closed mid-game, not just live transitions.
  const ownHandIds = game?.yourHand.map((card) => card.id).join(",") ?? "";
  useEffect(() => {
    if (view.status === "ended") {
      clearNotesForRoom(view.code);
      return;
    }
    if (view.youSeatId === null || ownHandIds === "") return;
    pruneNotesForSeat(view.code, view.youSeatId, ownHandIds.split(","));
  }, [ownHandIds, view.youSeatId, view.status, view.code]);

  function labelFor(seatId: string): string {
    return view.seats.find((seat) => seat.seatId === seatId)?.displayLabel ?? "…";
  }

  const ended = view.status === "ended";
  const endRevealDelay = useEndRevealDelay(ended, reconnecting);

  // Panel r1 (motion #1 / realtime #1): the viewer's own move in flight.
  // The server's refusal of a move arrives as an `error` frame the store
  // records (room-store's `actionError`); see usePendingAction for how a
  // move is confirmed, refused, timed out or lost to a dropped connection.
  const actionError = useRoomStore((state) => state.actionError);
  // The type of the last request actually sent: an error frame is pinned on
  // the move in flight only when that move was the last thing sent.
  const lastSentTypeRef = useRef<ActionRequestType | null>(null);
  const pendingAction = usePendingAction({
    game,
    reconnecting,
    showReconnecting,
    resyncEpoch,
    ended,
    actionError,
    lastSentTypeRef,
    onRejected: (given) => {
      if (given.cardId !== null) drag.dropOriginsRef.current.delete(given.cardId);
    },
    // No reply in time: redial now (nothing is resent, D-06); the first
    // fresh view after the reconnect decides the held move.
    onStalled: onRetryConnection,
  });
  const inFlight = pendingAction.pending;

  // D-06: defense in depth — a click that slips past a disabled control
  // still never reaches onAction while the view is stale or the game ended.
  // Panel r1: one play/discard/clue in flight at a time; a second is
  // dropped with a short notice saying why. Nothing is queued.
  function act(request: HanabiActionRequest, meta?: DropMeta): void {
    if (reconnecting || ended) return;
    const next = game !== null ? pendingActionFor(request, game, meta?.dropOffset ?? null) : null;
    if (next !== null) {
      if (pendingAction.isInFlight()) {
        if (next.cardId !== null) drag.dropOriginsRef.current.delete(next.cardId);
        pendingAction.nudgeStillSending();
        return;
      }
      pendingAction.begin(next);
    }
    lastSentTypeRef.current = request.type;
    onAction(request);
  }

  // Constructed above the early return (and `useHandDrag` called
  // unconditionally right after it) so the hook order never changes between
  // a null and a present `game` render.
  const ctx: ActionContext = { reconnecting, ended, labelFor };
  // UAT gap 11: 1280x720 is the minimum supported size, not the design
  // target — see useBoardZoom's own header comment. Read before the drag
  // hooks below (UAT gaps 27/28) so both can convert their screen-pixel
  // pointer measurements through the current zoom factor from their very
  // first render.
  const boardZoom = useBoardZoom();
  const drag = useHandDrag({ game, ctx, onDropRequest: act, zoom: boardZoom, resyncEpoch });
  const discardDrag = useDiscardDrag({ game, ctx, onDropRequest: act, zoom: boardZoom });

  // A new drag clears the last move's notice.
  const dragging = drag.dragState !== null;
  const { dismissNotice } = pendingAction;
  useEffect(() => {
    if (dragging) dismissNotice();
  }, [dragging, dismissNotice]);

  if (!game) {
    return (
      <main
        className="flex min-h-screen items-center justify-center px-[length:var(--space-md)]"
        style={{ backgroundColor: "var(--color-bg)" }}
      >
        {schemaMismatch ? (
          <p
            role="alert"
            data-testid="game-view-error"
            className="text-[length:var(--text-body)]"
            style={{ color: "var(--color-text)", lineHeight: "var(--text-body--line-height)" }}
          >
            This game couldn&apos;t be displayed — try refreshing.
          </p>
        ) : (
          <p
            role="status"
            className="text-[length:var(--text-body)]"
            style={{ color: "var(--color-text-muted)", lineHeight: "var(--text-body--line-height)" }}
          >
            Loading game…
          </p>
        )}
      </main>
    );
  }

  const controlsDisabled = reconnecting || ended;
  const teammates = teammatesInTurnOrder(
    game.otherHands,
    view.seats.map((s) => s.seatId),
    game.yourSeatId,
  );
  // HINT-03/D-05: every card's hint visibility, derived synchronously from
  // `game.history` alone — no timer, no mutable cell (see
  // hanabi-hint-logic.ts's header comment on why this must stay pure).
  // Covers own hand and every teammate hand so both `OwnHand` and
  // `TeammateHand` read from the one set.
  const hintsVisibleIds = new Set<string>();
  for (const card of game.yourHand) {
    if (hintsVisibleForCard(game.history, card.id, { keepVisible: keepHints })) {
      hintsVisibleIds.add(card.id);
    }
  }
  for (const hand of game.otherHands) {
    for (const card of hand.cards) {
      if (hintsVisibleForCard(game.history, card.id, { keepVisible: keepHints })) {
        hintsVisibleIds.add(card.id);
      }
    }
  }

  // D-16: only computed while a drag is in flight, so Table never carries
  // drop-zone highlight/reason styling outside an active drag.
  // Panel r1: while a move is in flight both zones read "Sending…".
  const sendingStatus = { enabled: false, reason: SENDING_LABEL };
  const dropStatus =
    drag.dragState !== null
      ? {
          play: inFlight !== null ? sendingStatus : dropZoneStatus(game, "play", drag.dragState.cardId, ctx),
          discard: inFlight !== null ? sendingStatus : dropZoneStatus(game, "discard", drag.dragState.cardId, ctx),
          hovered: drag.dragState.target.kind,
        }
      : null;

  // UAT gap 16: fired by a tile's own quick-clue popover — the target seat
  // and the clue are both already fully determined by which tile was
  // clicked, so this sends immediately and closes the popover, with no
  // separate "give clue" confirmation step.
  function handleGiveClue(targetSeatId: string, clue: Clue) {
    act({ type: "clue", targetSeatId, clue });
    setClueOpenCardId(null);
  }

  function handleToggleClueCard(cardId: string) {
    setClueOpenCardId((prev) => (prev === cardId ? null : cardId));
  }

  // HAND-02 (owner request, 2026-09-19): the keyboard fallback for a focused
  // own-hand tile — routed through the exact same `disabledReasonFor` gate
  // every other play/discard affordance (drag, the deleted buttons) used,
  // so an illegal key press (not your turn, discard at 8 clue tokens, etc.)
  // is silently a no-op rather than a bypass.
  function handleKeyAction(cardId: string, action: "play" | "discard") {
    if (!game) return;
    const reason = disabledReasonFor(game, { kind: action, selectedCardId: cardId }, ctx);
    if (reason !== null) return;
    act({ type: action, cardId });
  }

  // UAT gap 10/DISC-01: re-sorts the shared discardOrder by suit for every
  // player, through the same act()/reorderDiscard chokepoint a drag uses —
  // not a new action, not a local view toggle (see groupedBySuitOrder's
  // header comment). game.stacks' own order is the canonical suit order, so
  // Rainbow/Black variants sort correctly without a hardcoded suit list.
  function handleGroupDiscardBySuit() {
    if (!game) return;
    const cardIds = groupedBySuitOrder(
      game.discard,
      game.stacks.map((stack) => stack.suit),
    );
    act({ type: "reorderDiscard", cardIds });
  }

  return (
    <main
      data-testid="hanabi-board"
      // The RAW reconnecting flag (input off from the first instant), for
      // tests and tools: the banner and own seat label wait 400ms, so "no
      // banner" does not mean "connected".
      data-reconnecting={String(reconnecting)}
      className="table-backdrop relative flex min-h-screen flex-col gap-[3px] overflow-y-auto px-[length:var(--space-md)] py-0"
    >
      {/* 06.2-13: the gear trigger is absolutely positioned relative to this
          `<main>` (now `position: relative`), so it adds ZERO flow height
          to any band — UI-11's 1280x720 fit has no slack. */}
      <span
        className="absolute z-10"
        style={{
          top: "var(--space-sm)",
          right: "var(--space-sm)",
          height: 44,
          width: 44,
        }}
      >
        <button
          type="button"
          data-testid="settings-toggle"
          aria-label="Open settings"
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen(true)}
          className="relative inline-flex cursor-pointer items-center justify-center rounded-md border border-[var(--color-border)] bg-transparent text-[var(--color-text)] transition-colors hover:border-[var(--color-text-muted)] hover:bg-[var(--color-surface)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          style={{ width: 28, height: 28 }}
        >
          <Settings size={20} aria-hidden="true" color="var(--color-text)" />
          {/* fix(06.2-10) pattern, preserved: the enlarged touch-target span
              must be a DESCENDANT of the button, not a sibling. */}
          <span aria-hidden="true" className="absolute" style={{ inset: "-8px" }} />
        </button>
      </span>

      {showReconnecting && <ReconnectingBanner onRetry={onRetryConnection} seatHeld />}

      {/* UAT gap 11: the whole board+hands region scales uniformly above the
          1280x720 floor via CSS `zoom` (see useBoardZoom/computeBoardZoom) —
          `zoom` is 1 at/under the floor, so this wrapper is a no-op at the
          fit-tested viewport and every existing layout-budget measurement
          still holds byte-for-byte. */}
      <div className="flex min-h-0 flex-1 flex-col gap-[2px]" style={{ zoom: boardZoom }}>
        <div data-testid="teammates-band" className="flex flex-none flex-wrap justify-center gap-[length:var(--space-xs)]">
          <CluePreviewContext.Provider value={cluePreviewApi}>
            {teammates.map((hand) => (
              <TeammateHand
                key={hand.seatId}
                hand={hand}
                label={labelFor(hand.seatId)}
                connected={isSeatConnected(view.seats, hand.seatId)}
                variant={game.variant}
                isActive={hand.seatId === game.activeSeatId}
                justCluedIds={justCluedIds}
                game={game}
                ctx={ctx}
                openCardId={clueOpenCardId}
                onToggleCard={handleToggleClueCard}
                onGiveClue={handleGiveClue}
                hintsVisible={hintsVisibleIds}
                accumulateHints={keepHints}
                tileColor={tileColorCss}
              />
            ))}
          </CluePreviewContext.Provider>
        </div>

        <div className="flex min-h-0 flex-1 justify-center">
          <Table
            game={game}
            playZoneRef={drag.playZoneRef}
            discardZoneRef={drag.discardZoneRef}
            dropStatus={dropStatus}
            discardDragState={discardDrag.dragState}
            discardPendingOrder={discardDrag.pendingOrder}
            registerDiscardTile={discardDrag.registerTile}
            onDiscardTilePointerDown={discardDrag.onTilePointerDown}
            onGroupDiscardBySuit={controlsDisabled ? undefined : handleGroupDiscardBySuit}
            turnSignText={turnSignText(game, labelFor, ended)}
            isYourTurn={game.isYourTurn && !ended}
            labelFor={labelFor}
            reconnecting={reconnecting}
          />
        </div>

        {/* fix(06.2-10): testid added purely as a measurement hook — the
            OWN_BAND_PX layout-budget constant covers this ENTIRE row.
            HAND-02 (owner request, 2026-09-19, "maybe remove selecting a
            card? dont need play or discard buttons really"): the visible
            `CardActions` (Play/Discard buttons) row above the hand is gone
            — dragging a tile onto the Play/Discard zone (Table.tsx) plays
            or discards it, and a focused tile's P/D keys are the keyboard
            fallback (`handleKeyAction` below), with NO visible affordance.
            This row is now just OwnHand; every non-play preference control
            lives inside SettingsModal, opened by the gear trigger above.
            UAT gap 16: the deleted `CluePicker` (the large clue-target/
            clue-value menu that used to sit below the hand here) is gone —
            clue-giving now happens via each opponent tile's own quick-clue
            popover (TeammateCard/CluePopover). */}
        <div data-testid="bottom-controls-row" className="flex flex-none w-full flex-col items-center">
          <div className="flex w-full justify-center">
            <OwnHand
              cards={applyPendingOrder(game.yourHand, drag.pendingOrder)}
              variant={game.variant}
              roomCode={view.code}
              youSeatId={view.youSeatId}
              connected={!showReconnecting && (view.youSeatId !== null ? isSeatConnected(view.seats, view.youSeatId) : true)}
              isYourTurn={game.isYourTurn && !ended}
              turnText={turnIndicatorText(game, view.seats, labelFor, ended)}
              sending={inFlight !== null && !ended}
              justCluedIds={justCluedIds}
              disabled={controlsDisabled}
              onKeyAction={handleKeyAction}
              draggingCardId={drag.dragState?.cardId ?? null}
              dragOffset={drag.dragState?.offset ?? null}
              dropIndex={drag.dragState?.dropIndex ?? null}
              slotPitchPx={drag.dragState?.slotPitchPx ?? null}
              onCardPointerDown={drag.onCardPointerDown}
              registerSlot={drag.registerSlot}
              hintsVisible={hintsVisibleIds}
              accumulateHints={keepHints}
              tileColor={tileColorCss}
              sendingCardId={inFlight?.cardId ?? null}
              sendingOffset={inFlight?.dropOffset ?? null}
              returningCardId={pendingAction.returningCardId}
              notice={pendingAction.notice}
            />
          </div>
        </div>
      </div>

      <PhotoCredit credit={TABLE_IMAGE_CREDIT} theme="dark" />

      <FlyToLayer game={game} reconnecting={reconnecting} resyncEpoch={resyncEpoch} dropOrigins={drag.dropOriginsRef} />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        muted={audio.muted}
        volume={audio.volume}
        onToggleMute={() => audio.setMuted(!audio.muted)}
        onVolumeChange={audio.setVolume}
        keepHints={keepHints}
        onToggleKeepHints={handleToggleKeepHints}
        tileColorHex={tileColorHex}
        onTileColorChange={handleTileColorChange}
        isHost={isHost}
        onDeleteRoom={onDeleteRoom}
      />

      {ended && (
        <EndOverlay
          game={game}
          isHost={isHost}
          onRestartLobby={onRestartLobby}
          hostLabel={view.hostSeatId ? labelFor(view.hostSeatId) : undefined}
          revealDelayMs={endRevealDelay}
        />
      )}
    </main>
  );
}
