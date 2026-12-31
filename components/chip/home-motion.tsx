"use client";

// The chip's figures count up and the process steps run, each when its scene first comes in. The first-screen
// entrances are in chip.css: the headline's masked lines descend in parallel while the chip fades in.
import { useEffect } from "react";

const COUNT_MS = 1200, STEP_MS = 380;

function count(el: HTMLElement) {
  const to = Number(el.dataset.count), pad = Number(el.dataset.pad ?? 0), start = performance.now();
  requestAnimationFrame(function step(now) {
    const p = Math.min(1, Math.max(0, (now - start) / COUNT_MS)), e = 1 - Math.pow(1 - p, 3);
    el.textContent = String(Math.round(to * e)).padStart(pad, "0");
    if (p < 1) requestAnimationFrame(step);
  });
}

export function HomeMotion() {
  useEffect(() => {
    const figures = document.querySelector(".chip-readout"), steps = document.querySelector(".chip-steps");
    if (!figures || !steps) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      figures.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => { el.textContent = el.dataset.count!.padStart(Number(el.dataset.pad ?? 0), "0"); });
      steps.querySelectorAll(".chip-step").forEach((s) => s.classList.add("is-done"));
      return;
    }
    const timers: number[] = [];
    const later = (f: () => void, ms: number) => timers.push(window.setTimeout(f, ms));
    const io = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      io.unobserve(entry.target);
      if (entry.target === figures) { figures.querySelectorAll<HTMLElement>("[data-count]").forEach(count); return; }
      steps.querySelectorAll<HTMLElement>(".chip-step").forEach((st, i) => {
        later(() => st.classList.add("is-run"), i * STEP_MS);
        later(() => { st.classList.remove("is-run"); st.classList.add("is-done"); }, (i + 1) * STEP_MS);
      });
    }), { threshold: 0.25 });
    io.observe(figures); io.observe(steps);
    return () => { timers.forEach((t) => window.clearTimeout(t)); io.disconnect(); };
  }, []);
  return null;
}
