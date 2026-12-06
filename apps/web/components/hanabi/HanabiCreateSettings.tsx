const VARIANTS: { value: string; label: string; blurb: string }[] = [
  { value: "base", label: "Base", blurb: "5 suits" },
  { value: "rainbow", label: "Rainbow", blurb: "+ rainbow" },
  { value: "black", label: "Black", blurb: "+ rainbow & black" },
];

/**
 * D-12/D-17: Hanabi's create-room variant fieldset, shown on its start page
 * (`CreateSettings` in `game-catalog.ts`). Uncontrolled radios named by the `name` prop (the
 * per-game `config.hanabi` field, see `configFieldName`) — so the JS
 * enhancement reads its value via `FormData`, and the native form POST
 * (pre-hydration) carries it exactly the same way.
 *
 * 2026-12 polish pass: drawn as the same three-card segmented control the
 * lobby uses (HanabiLobbySettings.tsx), on the dark festival start page
 * (`.festival-variant` in globals.css). The selected card is styled from
 * CSS `:has(:checked)`, so it works before hydration with no React state.
 * Same radio contract as the lobby: a real `<input type="radio">`,
 * transparent and full-size (never `sr-only`, so a click lands on it), with
 * `aria-label` pinning the accessible name to exactly Base/Rainbow/Black.
 */
export function HanabiCreateSettings({ name }: { name: string }) {
  return (
    <fieldset className="flex flex-col gap-[length:var(--space-sm)]">
      <legend className="festival-label mb-[length:var(--space-xs)]">Variant</legend>
      <div className="grid grid-cols-3 gap-[length:var(--space-xs)]">
        {VARIANTS.map(({ value, label, blurb }) => (
          <label key={value} className="festival-variant">
            <input
              type="radio"
              name={name}
              value={value}
              aria-label={label}
              defaultChecked={value === "base"}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
            <span className="festival-variant-name">{label}</span>
            <span className="festival-variant-blurb">{blurb}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
