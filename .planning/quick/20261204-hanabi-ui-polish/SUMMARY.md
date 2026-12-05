# Quick task 20261204: Hanabi UI and smoothness polish

Owner ask (2026-12-04): "Can you improve the Hanabi game ui and smoothness of experience?" Later: PixelLab may be used for cleaner tiles; use multiple agents.

Process: persona panel (casual, veteran, motion, visual, realtime) scored the board, five fixer agents built in parallel worktrees, panel re-scored, two fixer agents closed the round-2 findings. Capped at 2 cycles. Reviews were code-reading only: no browser could run in the build container (Playwright's browser download is blocked there), so nothing here was seen on screen and the e2e suite was not run.

## Panel scores (1-10)

| Round | Look | Clarity | Feel | Fit | Overall |
|---|---|---|---|---|---|
| 1 (before) | 5.8 | 4.6 | 5.2 | 5.8 | 5.0 |
| 2 (after round-1 fixes) | 6.8 | 6.4 | 7.2 | 6.4 | 6.5 |

Round-2 fixes were not re-scored (cycle cap).

## What changed

Feel
- Your own play/discard holds at the drop point in a "Sending…" state until the server answers, then flies to its exact stack slot or discard tile; refusals and lost connections return it with a short shake and a one-line notice. Nothing is queued (D-06).
- FLIP slides for own-hand and discard reorders; new card deals in; landing pulse on arrival; sounds land with the card.
- A healthy tab-wake check no longer kills the next move's animation and sound (resync counter in room-store).

Clarity
- Turn sign leads with whose turn it is, then the last 3 moves ("Ana played Red 3", "Ben misplayed Blue 4: fuse lost", "Cy told you: Green, slots 2 and 4").
- Misplays: lost fuse flares, misplayed tile flashes red and keeps a small red corner notch.
- "Score n/max"; discard pile shows the newest tiles with a "+N older" badge.
- Clue popover shows what each choice touches ("Red (2 cards)") with a dashed preview on the touched cards.

Visuals and bugs
- Teammates' clue rings and the clue pulse were painted under the card art (invisible); fixed with named layers (lib/hanabi-layers.ts). Overlays now sit above board chrome.
- End screen: 40px score headline with a verdict; non-hosts see "Waiting for the host" instead of a link out of the room; it fades in ~900ms after a live game end.
- Own-hand backs: higher-contrast frame, slot number in the corner, full-opacity colour-clue chips; teammate chips keep clear of rank bursts.
- Dark fireworks-night Hanabi start page (FestivalStart).

Reconnect
- Hanabi-only "Try now" + "Your seat is held" compact banner, redial at most every 8s, verify a socket that stayed open through a long sleep, own seat shows Disconnected while reconnecting. Expedition unchanged.

Art
- PixelLab: 6 of 2000 subscription generations used, no paid credits. Generated card backs and table tiles were not shipped (owner decisions: empty picture-frame back, wood table texture). Options kept for the owner: shots/option-*.png.

## Owner decisions kept
Rank by burst count only, drag/P/D with no buttons, hints clear by default, fixed turn sign and discard placement, wood table, empty card-back interior, tint over teammate art, 1280x720 floor, UAT gap 15 (no disabled-reason text in the clue popover).
