"use client";

import { useEffect, useRef, useState } from "react";
import type { HanabiView } from "@games/rules";
import { cuesForTransition, type Cue } from "../../lib/hanabi-audio-cues";
import {
  createAudioEngine,
  DEFAULT_AUDIO_PREFS,
  readAudioPrefs,
  writeAudioPrefs,
  type AudioEngine,
} from "../../lib/hanabi-audio-synth";
import { GHOST_FLIGHT_MS } from "./FlyToLayer";
import { prefersReducedMotion } from "./flip-dom";

/** Cues for a card that flies to the stacks or the discard pile: they wait
 * out the fly-to ghost's flight so the sound lands with the card. A clue
 * has no flight and sounds at once. */
const LANDING_CUES: ReadonlySet<Cue> = new Set<Cue>(["play", "discard", "fuse", "stack-complete"]);

type Snapshot = { history: HanabiView["history"]; stacks: HanabiView["stacks"] };

export interface UseHanabiAudioResult {
  muted: boolean;
  volume: number;
  setMuted(muted: boolean): void;
  setVolume(volume: number): void;
}

/**
 * D-24..D-29: turns live `history` transitions into sound. The engine
 * (`createAudioEngine`) owns the underlying Web Audio context — this hook
 * never touches Web Audio APIs directly, only the pure `Cue` selection and
 * the engine's `unlock`/`play`/`setMuted`/`setVolume` surface.
 *
 * D-26: no context is created/resumed until the first `pointerdown` or
 * `keydown` anywhere on the page — the listeners remove themselves after
 * the first gesture.
 *
 * D-29: `prevRef` is reset to `null` on a real resync (room-store's
 * `resyncEpoch` moved: the first view after a reconnect), so that view is
 * treated as an initial mount (no catch-up cue backlog) rather than diffed
 * against the pre-drop history. A resume "verify" blip (reconnecting for one
 * round trip on a socket that never closed) is not a resync: the baseline
 * survives it, so the next live move still sounds.
 */
export function useHanabiAudio(
  game: HanabiView | null,
  reconnecting: boolean,
  resyncEpoch = 0,
): UseHanabiAudioResult {
  const engineRef = useRef<AudioEngine | null>(null);
  const prevRef = useRef<Snapshot | null>(null);
  const epochRef = useRef(resyncEpoch);
  const cueTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const [muted, setMutedState] = useState(DEFAULT_AUDIO_PREFS.muted);
  const [volume, setVolumeState] = useState(DEFAULT_AUDIO_PREFS.volume);

  // Lazily create the engine and load persisted prefs — never during SSR
  // render, only inside a mount effect.
  useEffect(() => {
    const engine = createAudioEngine();
    engineRef.current = engine;
    const prefs = readAudioPrefs();
    setMutedState(prefs.muted);
    setVolumeState(prefs.volume);
    engine.setMuted(prefs.muted);
    engine.setVolume(prefs.volume);
  }, []);

  // D-26: gesture-gated unlock. Listeners remove themselves after the
  // first pointerdown/keydown.
  useEffect(() => {
    function unlock() {
      engineRef.current?.unlock();
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    }
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    const timers = cueTimersRef.current;
    return () => {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  // D-27/D-28: play exactly the cues for entries that are new since the
  // last snapshot, then advance the baseline. D-29: a resync resets the
  // baseline first, so the catch-up view plays nothing.
  useEffect(() => {
    if (!game || reconnecting) return;
    if (epochRef.current !== resyncEpoch) {
      epochRef.current = resyncEpoch;
      prevRef.current = null;
    }
    const next: Snapshot = { history: game.history, stacks: game.stacks };
    const cues = cuesForTransition(prevRef.current, next);
    const engine = engineRef.current;
    if (engine && cues.length > 0) {
      const flightMs = prefersReducedMotion() ? 0 : GHOST_FLIGHT_MS;
      for (const cue of cues) {
        if (flightMs === 0 || !LANDING_CUES.has(cue)) {
          engine.play(cue);
          continue;
        }
        const timer = setTimeout(() => {
          cueTimersRef.current.delete(timer);
          engineRef.current?.play(cue);
        }, flightMs);
        cueTimersRef.current.add(timer);
      }
    }
    prevRef.current = next;
  }, [game, reconnecting, resyncEpoch]);

  function setMuted(nextMuted: boolean): void {
    setMutedState(nextMuted);
    engineRef.current?.setMuted(nextMuted);
    writeAudioPrefs({ muted: nextMuted, volume });
  }

  function setVolume(nextVolume: number): void {
    setVolumeState(nextVolume);
    engineRef.current?.setVolume(nextVolume);
    writeAudioPrefs({ muted, volume: nextVolume });
  }

  return { muted, volume, setMuted, setVolume };
}
