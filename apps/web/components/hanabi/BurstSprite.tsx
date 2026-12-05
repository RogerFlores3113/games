"use client";

import { useState } from "react";
import type { Suit } from "@games/rules";
import { burstImageRenderingFor, burstSpriteFor } from "../../lib/suit-visuals";
import { SuitGlyph } from "./SuitGlyph";

export interface BurstSpriteProps {
  suit: Suit;
  /** Rendered width and height in CSS px. */
  size: number;
}

/**
 * Art v2 (owner, 2026-12-05): one PixelLab pixel-art burst on a face-up
 * card. Decorative only (empty alt, aria-hidden): the card's identity is
 * carried by FireworkCardFace's own exposeSuit-gated label. If the image
 * cannot load, it falls back to the suit's vector silhouette (SuitGlyph),
 * so a missing file never leaves a blank card.
 */
export function BurstSprite({ suit, size }: BurstSpriteProps) {
  const [failed, setFailed] = useState(false);
  if (failed) return <SuitGlyph suit={suit} size={size} />;
  const sprite = burstSpriteFor(suit);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={sprite.src}
      alt=""
      aria-hidden="true"
      width={Math.round(size)}
      height={Math.round(size)}
      draggable={false}
      decoding="async"
      data-burst-sprite=""
      onError={() => setFailed(true)}
      style={{
        display: "block",
        width: size,
        height: size,
        imageRendering: burstImageRenderingFor(size, sprite.nativePx),
      }}
    />
  );
}
