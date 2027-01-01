"use client";

// Phones and browsers without WebGL: the same four scenes from still pictures, under the same camera (storyCam) and
// with the same timing as the 3D stage. The packaged chip gives way to our die seen from above, the camera closes in on
// the routing, then pulls back until the die is one of the 4,009 on a 150 mm wafer that catches the light.
//
// Every picture is centred on the die's centre (made from the abstracted die, docs/design/CHIP_STAGE.md). Each frame
// sets the layers' size directly, so the browser draws them at their real resolution instead of scaling one bitmap.
// The wafer is fetched on the landing after a few idle seconds, the routing (the heaviest) once the visitor moves on.
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { storyCam, waferAmount } from "@/lib/chip/camera.mjs";
import { useStory } from "@/components/chip/use-story";

const CENTRE = 950, DIE = 1900, CORE = 640, NEAR = 9900, WAFER = 158000, DISC = 150000, PITCH = 1980, DIES = 4009;   // µm
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function paint(root: HTMLElement, story: number) {
  const W = root.clientWidth, H = root.clientHeight;
  const cam = storyCam({ cx: CENTRE, cy: CENTRE, lz: 0 }, Math.max(1, story), W, H), umPx = Math.exp(cam.lz);
  const x = W / 2 + (CENTRE - cam.cx) / umPx, y = H / 2 - (CENTRE - cam.cy) / umPx;
  const wafer = waferAmount(story), leaving = smooth(0, .4, story);
  const place = (name: string, size: number, opacity: number) => {
    const layer = root.querySelector<HTMLElement>(`[data-layer="${name}"]`);
    if (!layer) return;
    layer.style.width = layer.style.height = `${size}px`;
    layer.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px)`;
    layer.style.opacity = String(opacity);
  };
  const seen = (um: number, from: number, to: number) => smooth(from, to, um / umPx / H);   // by its height on the screen
  place("wafer", WAFER / umPx, wafer);
  place("near", NEAR / umPx, wafer * seen(NEAR, .1, .3));
  place("die", DIE / umPx, leaving * seen(DIE, .05, .15));
  place("core", CORE / umPx, seen(CORE, .5, 1.2));
  place("package", Math.min(W * .96, H * .92) * (1 + .35 * leaving), 1 - leaving);
  // the wafer's reflection band sweeps in and its violet film comes up
  place("sheen", DISC / umPx, wafer);
  place("glow", DISC / umPx, wafer);
  root.style.setProperty("--sweep", `${(1 - wafer) * 100 + 30}%`);
  root.style.setProperty("--wafer", String(wafer));
  // dies in view: the visible window in die pitches, never more than the wafer holds
  const across = (px: number) => Math.min(px * umPx, DISC) / PITCH;
  const count = root.querySelector<HTMLElement>("[data-count-dies]");
  if (count) count.textContent = Math.min(DIES, Math.max(1, Math.round(across(W) * across(H) * .78))).toLocaleString("en-US");
}

export function ChipBackdrop({ scene, light, isHome, onReady }: { scene: number; light: boolean; isHome: boolean; onReady: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [deep, setDeep] = useState(false);       // the wafer wanted
  const [moved, setMoved] = useState(false);     // the visitor left the first scene
  if (scene > 0 && !moved) { setMoved(true); setDeep(true); }
  const story = useStory(scene, (at) => { if (root.current) paint(root.current, at); });
  const repaint = useEffectEvent(() => { if (root.current) paint(root.current, story.current); });
  useEffect(() => {
    let cancelled = false;
    const images = Array.from(root.current?.querySelectorAll<HTMLImageElement>("img") ?? []);
    void Promise.allSettled(images.map((image) => image.decode())).then(() => { if (!cancelled) onReady(); });
    return () => { cancelled = true; };
  }, [onReady]);
  useEffect(() => {
    if (!isHome) return;                         // the other pages hide the chip
    const idle = window.setTimeout(() => setDeep(true), 3500);
    return () => clearTimeout(idle);
  }, [isHome]);
  useEffect(() => {
    const size = new ResizeObserver(repaint);
    size.observe(root.current!);
    return () => size.disconnect();
  }, []);
  useEffect(() => { repaint(); }, [deep, moved]);
  return <div className="chip-backdrop" ref={root}>
    {/* eslint-disable @next/next/no-img-element -- sized every frame by hand; next/image adds nothing here */}
    {deep && <img data-layer="wafer" src="/chip/wafer.webp" alt="" decoding="async" />}
    {deep && <img data-layer="near" src="/chip/wafer-near.webp" alt="" decoding="async" />}
    <img data-layer="die" src="/chip/die-still.webp" alt="" decoding="async" />
    {moved && <img data-layer="core" src="/chip/core-base.webp" alt="" decoding="async" />}
    <img data-layer="package" src={light ? "/chip/package-still-light.webp" : "/chip/package-still.webp"} alt="" decoding="async" fetchPriority="high" />
    {/* eslint-enable @next/next/no-img-element */}
    <i data-layer="sheen" className="chip-backdrop__sheen" />
    <i data-layer="glow" className="chip-backdrop__glow" />
    <p className="chip-backdrop__count"><b data-count-dies>1</b> DIES · 150 mm</p>
  </div>;
}
