"use client";

import { useEffect } from "react";

/** Re-align a #section URL while fonts and layout settle so the heading stays clear of the sticky header. */
export function GuideHash() {
  useEffect(() => {
    if (!window.location.hash) return;
    let active = true;
    let frame = 0;
    const align = () => {
      if (!active || !window.location.hash) return;
      let id: string;
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return;
      }
      if (!id) return;
      document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "instant" });
    };
    const schedule = () => {
      if (!active) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(align);
    };
    const main = document.querySelector("main");
    const observer = main && typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    const stop = () => {
      active = false;
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
    const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    events.forEach((name) => window.addEventListener(name, stop, { passive: true, once: true }));

    if (main) observer?.observe(main);
    align();
    void document.fonts?.ready.then(schedule);
    document.fonts?.addEventListener("loadingdone", schedule);
    window.addEventListener("load", schedule, { once: true });

    return () => {
      stop();
      events.forEach((name) => window.removeEventListener(name, stop));
      document.fonts?.removeEventListener("loadingdone", schedule);
      window.removeEventListener("load", schedule);
    };
  }, []);
  return null;
}
