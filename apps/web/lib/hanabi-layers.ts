/**
 * One named stacking order for the Hanabi board, so a z-index is never a
 * bare number chosen in isolation.
 *
 * Two scopes:
 *
 * 1. Inside a card tile (`TeammateCard`, `OwnHandCard`). Each tile button is
 *    `isolation: isolate`, so these values only order the tile's own layers
 *    against each other and never leak out to compete with the board's
 *    overlays. Bottom to top: the card art, the tile-colour tint (UAT gap 7:
 *    the tint paints ABOVE the art), the clue ring and fact chips, then the
 *    transient clue pulse. Before this module the teammate art sat at
 *    z-index 10 and the tint at 11 while the hint ring and pulse had no
 *    z-index at all, so both painted underneath the opaque art and a
 *    teammate's clue ring was hidden.
 *
 * 2. The page. Board chrome (the settings gear, the photo credit, the drop
 *    zone reason labels) sits at 10; the clue popover and the fly-to ghosts
 *    at 20; the full-screen board overlays (the end-of-game screen and the
 *    expanded discard pile) at 25; and the settings modal at 30, so it still
 *    opens above everything. Before this, the end and discard overlays had no
 *    z-index, so z-10 chrome and z-10/11 tile art painted over their scrims.
 */
export const CARD_LAYER = {
  art: 10,
  tint: 11,
  hint: 12,
  /** The slot index chip on an own-hand card back (sits with the hints). */
  label: 12,
  pulse: 13,
} as const;

export const BOARD_LAYER = {
  chrome: 10,
  /** The viewer's own card while it is lifted, held mid-send, or sliding
   * home after a refusal: above chrome and the drop-zone labels, below the
   * popover, the fly-to ghosts and every overlay. */
  heldCard: 19,
  popover: 20,
  flyTo: 20,
  /** The one-line note about the viewer's last move, above the own hand. */
  notice: 21,
  overlay: 25,
  settings: 30,
} as const;
