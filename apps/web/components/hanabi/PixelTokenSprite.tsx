import type { ReactNode } from "react";

/**
 * How far the vector fallback is inset inside a pixel token's box. The
 * PixelLab token PNGs are 27x27 with an opaque 24px disc at (1,1); a vector
 * disc drawn 5px smaller and centred sits wholly under that disc, so it
 * never peeks out around the pixel art while the PNG is shown.
 */
export const TOKEN_FALLBACK_INSET_PX = 2.5;

export interface PixelTokenSpriteProps {
  size: number;
  src: string;
  /** The vector token, shown only if the PNG fails to load. */
  children: ReactNode;
}

/**
 * 2026-12-05 (owner: "So you didnt use pixellab for the art of the tiles"):
 * a PixelLab pixel token drawn 1:1 at the board's token size with
 * `image-rendering: pixelated`, over its vector fallback. `alt=""` so a
 * failed load shows nothing of its own and the vector underneath shows
 * through. Decorative (`aria-hidden`): the token COUNT is the accessible
 * fact, carried as sr-only text by TokenColumn.
 */
export function PixelTokenSprite({ size, src, children }: PixelTokenSpriteProps) {
  return (
    <span aria-hidden="true" className="relative inline-block align-top" style={{ width: size, height: size }}>
      <span className="absolute" style={{ left: TOKEN_FALLBACK_INSET_PX, top: TOKEN_FALLBACK_INSET_PX, lineHeight: 0 }}>
        {children}
      </span>
      {/* A 27px sprite drawn 1:1: next/image's optimiser would resample it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        draggable={false}
        decoding="async"
        className="pointer-events-none absolute left-0 top-0 select-none"
        style={{ width: size, height: size, imageRendering: "pixelated" }}
      />
    </span>
  );
}
