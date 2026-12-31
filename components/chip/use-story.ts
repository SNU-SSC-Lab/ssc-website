"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { clamp01, inOutCubic } from "@/lib/chip/camera.mjs";

const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** How long the move from one scene to the next takes: --scene-ms in app/chip.css. */
export const sceneMs = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--scene-ms")) || 950;

/** Runs the story from where it is to `scene`, calling `show` with every position in between (1.5: halfway from the
 *  die to the routing). Returns that position. */
export function useStory(scene: number, show: (at: number) => void) {
  const at = useRef(scene);
  const move = useEffectEvent((to: number) => { at.current = to; show(to); });
  useEffect(() => {
    const from = at.current;
    if (from === scene) return;
    if (reduceMotion()) { move(scene); return; }
    const ms = sceneMs(), start = performance.now();
    let raf = requestAnimationFrame(function step(now) {
      const t = clamp01((now - start) / ms);
      move(from + (scene - from) * inOutCubic(t));
      if (t < 1) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [scene]);
  return at;
}
