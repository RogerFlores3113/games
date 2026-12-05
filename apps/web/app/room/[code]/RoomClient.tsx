"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { nanoid } from "nanoid";
import type { ClientMessage } from "@games/schema";
import { useRoomSocket } from "../../../lib/room-socket";
import { useRoomStore } from "../../../lib/room-store";
import { consumePendingRoomCookie } from "../../../lib/pending-room-cookie";
import {
  clearPendingConfig,
  clearPendingGame,
  configToApply,
  readPendingConfig,
} from "../../../lib/pending-room";
import {
  clearDisplayName,
  readDisplayName,
  readSeatToken,
  seatTokenKey,
  writeDisplayName,
} from "../../../lib/seat-token";
import { RefusalCard, type RefusalCardReason } from "../../../components/RefusalCard";
import { JoinForm } from "../../../components/JoinForm";
import { Lobby } from "../../../components/Lobby";
import { BOARD_COMPONENTS, CONNECTION_PROFILES, LOBBY_COMPONENTS } from "../../../components/game-ui";
import { Button } from "../../../components/Button";
// Behind the dev gate (lib/dev/dev-gate.ts) written out here: only a check
// on literal env reads in this module folds at build time, so a production
// build emits no dev-panel chunk at all. dev-gate.test.ts pins the form.
const DevPanel =
  process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_DEV_MODE === "1"
  ? dynamic(() => import("../../../components/dev/DevPanel").then((m) => m.DevPanel), {
      ssr: false,
    })
  : null;

export interface RoomClientProps {
  code: string;
}

/** A saved seat token has no display name attached — the server reuses the
 * seat's already-persisted display name on reclaim and ignores whatever the
 * client sends here, so this placeholder only needs to satisfy
 * `DisplayNameSchema`'s non-empty requirement (see `room-state.ts`
 * `joinRoom`: a matching `seatToken` is ALWAYS a reclaim). */
const RECONNECT_PLACEHOLDER_NAME = "Player";

/** Legacy per-tab location of the host's name, written by builds before
 * WR-06 moved it to localStorage (`readDisplayName`). Read-only fallback so
 * a tab opened before the deploy still auto-joins under its real name. */
function readLegacySessionDisplayName(code: string): string | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  try {
    return window.sessionStorage.getItem(`${seatTokenKey(code)}:displayName`) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Owns the room flow: reads a saved seat token / stored display name on
 * mount, connects immediately when either exists (D-03, D-05 — no name
 * re-entry on reattach), otherwise shows `JoinForm` first. Then switches on
 * the store's connection status and the server-pushed `RoomView.status`.
 */
export function RoomClient({ code }: RoomClientProps) {
  const [displayName, setDisplayName] = useState<string | undefined>(undefined);
  const [checkedStorage, setCheckedStorage] = useState(false);
  const [joinFailed, setJoinFailed] = useState(false);

  useEffect(() => {
    // D-17: a pre-hydration native create POST hands its choices to this
    // page through a short-lived cookie rather than the URL — consumed
    // first, in the same tick as the storage read below, so the auto-join
    // sees the name immediately.
    consumePendingRoomCookie(code);
    // WR-06: the name lives in localStorage next to the seat token, so a new
    // tab or a released lobby seat rejoins under the player's real name.
    const storedName = readDisplayName(code) ?? readLegacySessionDisplayName(code);
    const hasSeatToken = Boolean(readSeatToken(code));
    if (storedName || hasSeatToken) {
      setDisplayName(storedName ?? RECONNECT_PLACEHOLDER_NAME);
    }
    setCheckedStorage(true);
  }, [code]);

  if (!checkedStorage) {
    // Avoid a flash of the join form while we check for a saved seat token.
    return null;
  }

  if (displayName === undefined) {
    return (
      <JoinForm
        code={code}
        error={joinFailed ? "Couldn't join with that name — try another." : undefined}
        onJoin={(name) => {
          writeDisplayName(code, name);
          setJoinFailed(false);
          setDisplayName(name);
        }}
      />
    );
  }

  return (
    <ConnectedRoom
      code={code}
      displayName={displayName}
      onJoinFailed={() => {
        setJoinFailed(true);
        setDisplayName(undefined);
      }}
    />
  );
}

function ConnectedRoom({
  code,
  displayName,
  onJoinFailed,
}: {
  code: string;
  displayName: string;
  onJoinFailed: () => void;
}) {
  const status = useRoomStore((state) => state.status);
  const refusalReason = useRoomStore((state) => state.refusalReason);
  const view = useRoomStore((state) => state.view);
  // Opt-in per game, keyed by gameId like the boards. Unknown until the
  // first view arrives, so the first connect always uses the defaults; the
  // socket reads these through refs, so learning the game later never
  // replaces a live socket.
  const connectionProfile = view ? CONNECTION_PROFILES[view.gameId] : undefined;
  const { socket, reclaimSeat, retryNow } = useRoomSocket({
    code,
    displayName,
    reconnectCapMs: connectionProfile?.reconnectCapMs,
    verifyOnResume: (connectionProfile?.verifyOnResume ?? false) && view?.status !== "lobby",
  });
  const closeReason = useRoomStore((state) => state.closeReason);
  // D-11: guards against double-firing reclaimSeat on a double-click — reset
  // whenever we leave "superseded" so a tab superseded AGAIN later still has
  // a live button, never a permanently-disabled one.
  const [reclaiming, setReclaiming] = useState(false);

  useEffect(() => {
    if (status !== "superseded") {
      setReclaiming(false);
    }
  }, [status]);

  useEffect(() => {
    if (status !== "join_failed") return;
    // WR-05: the server rejected the join frame. The seat token was already
    // validated before sending (`readJoinSeatToken`), so the stored name is
    // what gets discarded — the token is kept, so re-entering a name still
    // reclaims the seat. Unmounting this component closes the socket.
    clearDisplayName(code);
    useRoomStore.getState().reset();
    onJoinFailed();
  }, [status, code, onJoinFailed]);

  useEffect(() => {
    if (!view) return;
    // D-06: a reconnecting socket's last view is stale — never auto-send
    // against it. The next fresh `joined`/`state` frame re-runs this effect.
    if (status === "reconnecting") return;
    // D-01 (client side): the pending game was only ever needed on the
    // first `join` frame (already sent by room-socket.ts's onOpen) — clear
    // it once a view has arrived, whether or not this viewer is the host.
    clearPendingGame(code);
    // WR-04: apply the config picked on the create screen, once, through
    // the ordinary host-only `set_config` message (D-04). Cleared on the
    // first seated view either way, so it can never fire later or for a
    // joiner.
    const target = configToApply(view, readPendingConfig(code));
    clearPendingConfig(code);
    if (target !== null) {
      socket.send(JSON.stringify({ type: "set_config", config: target } satisfies ClientMessage));
    }
  }, [view, code, socket, status]);

  function send(message: ClientMessage) {
    // D-06: controls are already disabled while reconnecting, but this is
    // the single dispatch chokepoint for both Lobby and HanabiBoard, so it
    // guards here too rather than trusting every caller.
    if (status === "reconnecting") return;
    socket.send(JSON.stringify(message));
  }

  if (status === "refused" && refusalReason) {
    const reason: RefusalCardReason = refusalReason === "full" ? "full" : "in_progress";
    return <RefusalCard reason={reason} />;
  }

  if (status === "superseded") {
    return (
      <main
        className="flex min-h-screen flex-col items-center justify-center gap-[length:var(--space-md)] px-[length:var(--space-md)]"
        style={{ backgroundColor: "var(--color-bg)" }}
      >
        <p
          className="text-[length:var(--text-body)]"
          style={{ color: "var(--color-text-muted)", lineHeight: "var(--text-body--line-height)" }}
        >
          This room was opened in another tab.
        </p>
        {/* D-11: user action only — this button is the ONLY way a superseded
            tab reconnects. It never fires automatically, so two tabs can
            never ping-pong each other into an auto-supersede loop. No
            confirmation dialog: reclaiming ends the OTHER tab's session,
            which is this player's own other device, not another player's
            (UI-SPEC Destructive actions). */}
        <Button
          variant="primary"
          data-testid="use-this-tab-button"
          disabled={reclaiming}
          onClick={() => {
            setReclaiming(true);
            reclaimSeat();
          }}
        >
          Use this tab
        </Button>
      </main>
    );
  }

  if (status === "abandoned") {
    return (
      <main
        className="flex min-h-screen items-center justify-center px-[length:var(--space-md)]"
        style={{ backgroundColor: "var(--color-bg)" }}
      >
        <p
          className="text-[length:var(--text-body)]"
          style={{ color: "var(--color-text-muted)", lineHeight: "var(--text-body--line-height)" }}
        >
          {closeReason === "host_deleted" ? "The host closed this room." : "This room closed after sitting idle."}
        </p>
      </main>
    );
  }

  if (!view) {
    // "connecting" / "joining" — the socket hasn't produced a server view
    // yet. Still no board and no partial state (ROOM-07/D-14 applies
    // structurally here too), but this MUST render something visible: an
    // empty <main> made every connection failure indistinguishable from a
    // broken app. A rejected handshake (wrong origin, worker down) left a
    // permanently blank page with no signal to the player or to us.
    return (
      <main
        className="flex min-h-screen items-center justify-center px-[length:var(--space-md)]"
        style={{ backgroundColor: "var(--color-bg)" }}
      >
        <p
          role="status"
          className="text-[length:var(--text-body)]"
          style={{ color: "var(--color-text-muted)", lineHeight: "var(--text-body--line-height)" }}
        >
          Connecting to room {code}…
        </p>
      </main>
    );
  }

  const devPanel = DevPanel ? (
    <DevPanel view={view} send={send} disabled={status === "reconnecting"} />
  ) : null;

  if (view.status === "lobby") {
    const GameLobby = LOBBY_COMPONENTS[view.gameId] ?? Lobby;
    return (
      <>
        <GameLobby
          view={view}
          onSetConfig={(config: unknown) => send({ type: "set_config", config })}
          onStartGame={() => send({ type: "start_game" })}
          reconnecting={status === "reconnecting"}
        />
        {devPanel}
      </>
    );
  }

  // D-11: the board comes from a gameId-keyed map, not an `if`/`else` naming
  // Hanabi. A view whose gameId has no registered board (an old/unknown
  // gameId) renders nothing game-specific rather than crashing — the
  // reconnecting/error states above already cover every other case.
  const Board = BOARD_COMPONENTS[view.gameId];
  if (!Board) {
    return null;
  }
  return (
    <>
      <Board
        view={view}
        onAction={(request) =>
          // D-07: actionId is minted once per user intent (one click). If a
          // retry path is ever added it MUST reuse the same id verbatim rather
          // than minting a new one, or server-side dedup is defeated.
          send({ type: "game_action", actionId: nanoid(), request })
        }
        reconnecting={status === "reconnecting"}
        // Owner request (2026-09-18): same one-actionId-per-click idempotency
        // shape as `game_action` above, tracked server-side against
        // `Seat.lastAppliedRoomActionId` (a separate field, room-state.ts).
        onDeleteRoom={() => send({ type: "delete_room", actionId: nanoid() })}
        onRestartLobby={() => send({ type: "restart_lobby", actionId: nanoid() })}
        onKickVote={(targetSeatId, kick) => send({ type: "kick_vote", targetSeatId, kick })}
        onRetryConnection={retryNow}
      />
      {devPanel}
    </>
  );
}
