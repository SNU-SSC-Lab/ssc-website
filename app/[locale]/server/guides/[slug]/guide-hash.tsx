"use client";

import { useEffect } from "react";

const QUIET_MS = 400;
const MAX_MS = 2500;

/** Re-align a #section URL while fonts and layout settle so the heading stays clear of the sticky header.
 *  Stops as soon as layout settles or the user scrolls (including dragging the native scrollbar). */
export function GuideHash() {
  useEffect(() => {
    if (!window.location.hash) return;
    let active = true;
    let frame = 0;
    let selfScrolling = false;
    let settleTimer = 0;
    let loaded = document.readyState === "complete";
    let fontsReady = false;

    const main = document.querySelector("main");
    const observer = main && typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => schedule()) : null;
    const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

    const stop = () => {
      if (!active) return;
      active = false;
      cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      window.clearTimeout(maxTimer);
      observer?.disconnect();
      window.removeEventListener("scroll", onScroll);
      events.forEach((name) => window.removeEventListener(name, stop));
      document.fonts?.removeEventListener("loadingdone", onFonts);
      window.removeEventListener("load", onLoad);
    };

    const armSettle = () => {
      if (!active || !loaded || !fontsReady) return;
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(stop, QUIET_MS);
    };

    const align = () => {
      if (!active || !window.location.hash) return;
      let id: string;
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return;
      }
      if (!id) return;
      const target = document.getElementById(id);
      if (!target) return;
      selfScrolling = true;
      target.scrollIntoView({ block: "start", behavior: "instant" });
      requestAnimationFrame(() => { selfScrolling = false; });
      armSettle();
    };

    const schedule = () => {
      if (!active) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(align);
    };

    const onScroll = () => {
      if (!selfScrolling) stop();
    };
    const onLoad = () => { loaded = true; schedule(); };
    const onFonts = () => { fontsReady = true; schedule(); };

    const maxTimer = window.setTimeout(stop, MAX_MS);
    window.addEventListener("scroll", onScroll, { passive: true });
    events.forEach((name) => window.addEventListener(name, stop, { passive: true, once: true }));
    if (main) observer?.observe(main);
    align();
    if (document.fonts) {
      void document.fonts.ready.then(onFonts);
      document.fonts.addEventListener("loadingdone", onFonts);
    } else {
      fontsReady = true;
      armSettle();
    }
    if (!loaded) window.addEventListener("load", onLoad, { once: true });

    return stop;
  }, []);
  return null;
}
