# games.rogerflores.dev

Real-time multiplayer board games you play by sharing a link. The web app
(`apps/web`, Next.js) runs on Vercel; the game server (`apps/worker`, a
Cloudflare Worker with one Durable Object per room) holds the authoritative
state and sends each seat its own filtered view.

## Hanabi dev mode

Dev mode lets one person test Hanabi locally from one browser: start a
table of bots, play any seat, deal from a seed, and jump straight to the
middle of a game, the final round, the last fuse or the end. It works for
Base, Rainbow and Black.

### Start it

From the repo root:

```sh
npm run dev
```

This starts the worker on `localhost:8787` with dev mode on and the web app
on `localhost:3000`, in one terminal. Ctrl-C stops both. If port 3000 is
taken, pick another: `WEB_PORT=3200 npm run dev`.

To run them in two terminals instead:

```sh
npm run dev:worker   # wrangler dev --port 8787 --var DEV_MODE:1
npm run dev:web      # next dev (the web app talks to localhost:8787 by default)
```

Then open **http://localhost:3000/hanabi/start**.

### The controls

**On the start page**

- **Play solo (dev)**: pick the variant with the usual radio buttons and
  the number of players in the select beside the button (2 to 5), then press
  it. You get a room filled with bots, already started, with you in seat 1.

**The dev toolbar** (bottom left of the room page)

- **DEV** opens and closes the dev panel; the backtick key (`` ` ``) does
  the same. The arrow folds the toolbar away.
- **Fill with bots and start** (lobby only): adds bots up to the player
  count and starts the game.
- **Seat tabs**: **New seat tab** (lobby only) opens a tab that joins as
  one more player, so you can play every seat by hand. The select switches
  this tab to another seat you hold. Each seat tab has its own address,
  `/room/CODE?seat=2`, and keeps its own seat token.
- **Redeal** (seed, variant): deals a fresh game from that seed. The same
  seed always deals the same cards.
- **Play** (turns): the bot plays that many turns for every seat, to get to
  a mid-game position.
- **Final round**: plays on until the deck is empty, so the final round
  has started.
- **Tokens** (clues, fuses): sets the clue tokens (0 to 8) and fuses used
  (0 to 2). Fuses 2 means one more misplay ends the game.
- **Win** completes every stack; **Lose** burns the last fuse. Both end the
  game, so you can see the end screen.
- **Bots play**: when on, bot seats take their turns by themselves.

**The dev panel**

- **Autoplay**: plays a number of steps for your seat or for everyone, and
  can stop at the next milestone (the final round, or the game's end).
- **Shortcuts**: everything on the toolbar, plus **Make it a seat's turn**,
  **Set a stack's height** and **Put a card in a hand** (any seat, slot,
  suit and rank).
- **Reveal**: **Reveal all hands** shows every hand (yours included), the
  next 15 cards in the deck (next draw first), the stacks and the discard,
  as short labels such as `R3` (red 3), `M2` (rainbow 2) or `K5` (black 5).
- **State**: the full game state as JSON. Edit it and press Apply; a state
  that breaks the rules (a card counted twice, a token out of range) is
  refused with the reason.
- **Snapshots**: save the current state by name and load it into any room
  later (seats are renamed to that room's).

### Good to know

- Bots look at their own hands to choose a move. They test the rules, they
  do not play like a person.
- Bot seats have no browser connected, so the board shows them as
  disconnected.
- With **Bots play** on, all bot turns run back to back right after yours.
- Stop `npm run dev` before running the Playwright tests: they start their
  own servers, and a reused worker skips their shortened timers. The dev
  mode e2e tests are in `e2e/dev-mode.spec.ts`.

### How dev mode is kept out of production

- **Worker**: dev commands are refused unless the worker's `DEV_MODE`
  variable is `1` or `true`. Only `npm run dev:worker` (and so
  `npm run dev`) passes `--var DEV_MODE:1`. `wrangler.jsonc` and the build
  script never set it, so a deployed worker has dev mode off.
  `apps/worker/src/dev-mode.test.ts` pins all three.
- **Web app**: the dev tools load only through dynamic imports behind
  `process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_DEV_MODE === "1"`,
  written out in the importing file. Next folds that to `false` in a
  production build, so the toolbar, panel, Play solo and seat tabs are not in
  the build output at all. `?seat=N` is ignored in production for the same
  reason. `apps/web/lib/dev/dev-gate.test.ts` pins every entry point.
- Even if the web gate were opened by mistake, a production worker still
  refuses every dev command, and each seat still only receives its own
  filtered view.
