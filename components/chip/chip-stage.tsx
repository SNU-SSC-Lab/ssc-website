"use client";

// The chip stage lives in the locale layout, so it survives client navigations. The landing page shows it;
// a page covers it (and it stops drawing). Moving between them is a flight over the chip:
//   landing → page : fly to the page's block → select it → the selection grows into the page
//   page → page    : the page thins out while the camera glides from module to module → a quick opening (~1.2 s)
//   page → landing : the page folds back onto its block → fly out
// The canvas lies in the landing's first screen and scrolls away with it; for a flight it is laid over the window.
// Browsers that should not run it (phones, no WebGL2, data saver) get still images and plain navigation.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { entrySide } from "@/lib/chip/camera.mjs";
import { blockFor, slugOf } from "@/lib/chip/targets.mjs";
import { ChipBackdrop } from "@/components/chip/chip-backdrop";
import { useStory } from "@/components/chip/use-story";

type Block = { id: number; special: number; inst: string; module: string; cells: number; bbox: number[]; box?: number[]; center: number[]; port?: string; split?: [number, number] };
type Rect = { left: number; top: number; right: number; bottom: number };
type Engine = {
  modules: Block[];
  setMode(m: "home" | "page"): void; setStory(s: number): void; setHover(id: number): void; setLight(on: boolean): void; hold(on: boolean): void;
  flyTo(b: Block, o?: { fast?: boolean }): Promise<void>; flyHome(): Promise<void>; placeAt(b: Block): void;
  setDive(on: boolean): void; rect(b: Block): Rect | null; destroy(): void;
};
type ChipApi = {
  ready: boolean;
  /** Call from a Link's onNavigate: takes over the navigation when the stage can animate it. */
  intercept(event: { preventDefault(): void }, href: string): void;
  hover(slug: string | null): void;
  /** the landing's scene: 0 package, 1 die, 2 routing, 3 wafer */
  scene: number;
  goTo(scene: number): void;
};

const ChipContext = createContext<ChipApi>({ ready: false, intercept: () => {}, hover: () => {}, scene: 0, goTo: () => {} });
export const useChip = () => useContext(ChipContext);

const reduceMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const lightTheme = () => document.documentElement.dataset.theme !== "dark";
const watchTheme = (changed: () => void) => {
  const watch = new MutationObserver(changed);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => watch.disconnect();
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const insetOf = (r: Rect) => `inset(${r.top}px ${innerWidth - r.right}px ${innerHeight - r.bottom}px ${r.left}px)`;
const page = (alpha: number) => `rgb(var(--chip-page-rgb) / ${alpha})`;   // the curtain turns into the steel of the page it opens
/** The block's box in the window (the engine measures inside its canvas). */
function boxOf(engine: Engine, canvas: HTMLCanvasElement, block: Block): Rect | null {
  const r = engine.rect(block), at = canvas.getBoundingClientRect();
  return r && { left: r.left + at.left, top: r.top + at.top, right: r.right + at.left, bottom: r.bottom + at.top };
}

export function ChipStage({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const curtainRef = useRef<HTMLDivElement>(null);
  const selRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const busy = useRef(false);
  const pathRef = useRef(pathname);
  const [supported, setSupported] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);
  const slug = slugOf(pathname);
  const onHome = slug === "";
  const [scene, setScene] = useState(0);
  const [wasHome, setWasHome] = useState(onHome);
  if (wasHome !== onHome) { setWasHome(onHome); setScene(0); }   // the landing always opens on its first scene
  const light = useSyncExternalStore(watchTheme, lightTheme, () => true);
  const story = useStory(scene, (at) => engineRef.current?.setStory(at));

  // start the engine after first paint, only where it should run
  useEffect(() => {
    let cancelled = false;
    const fallback = () => {
      if (cancelled) return;
      cancelled = true;
      engineRef.current?.destroy();
      engineRef.current = null;
      setSupported(false);
    };
    // A stalled download falls back to the static scene.
    const timeout = window.setTimeout(fallback, 12000);
    const start = async () => {
      try {
        const mod = await import("@/lib/chip/engine.mjs");
        if (cancelled) return;
        const ok = mod.chipStageSupported();
        if (!ok || !canvasRef.current) { clearTimeout(timeout); fallback(); return; }
        setSupported(true);
        const engine = (await mod.createChipEngine(canvasRef.current, { light: lightTheme(), startStory: story.current, onReady: () => {
          if (cancelled) return;
          clearTimeout(timeout);
          setReady(true);
        } })) as Engine | null;
        if (cancelled) { engine?.destroy(); return; }
        if (!engine) { clearTimeout(timeout); fallback(); return; }
        engineRef.current = engine;
        engine.setLight(lightTheme());   // it may have changed while the textures loaded
        const s = slugOf(pathRef.current);
        if (s === "") { engine.setMode("home"); engine.setStory(story.current); }
        else {
          // Covered pages intentionally do not draw; their loaded engine needs no first-frame deadline.
          clearTimeout(timeout);
          const b = blockFor(s, engine.modules); if (b) engine.placeAt(b); engine.setMode("page");
        }
      } catch { clearTimeout(timeout); fallback(); }
    };
    const idle = (window as Window & { requestIdleCallback?: (f: () => void) => number }).requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 120));
    idle(() => { if (!cancelled) void start(); });
    return () => { cancelled = true; clearTimeout(timeout); engineRef.current?.destroy(); engineRef.current = null; };
  }, [story]);

  useEffect(() => { engineRef.current?.setLight(light); }, [light]);

  // route changes that we did not animate (back/forward, typed URLs) just put the stage in the right state
  useEffect(() => {
    pathRef.current = pathname;
    document.documentElement.dataset.chip = onHome ? "home" : "page";
    const engine = engineRef.current;
    if (!engine || busy.current) return;
    if (onHome) { engine.setMode("home"); engine.setDive(false); void engine.flyHome(); }   // still on a block (e.g. a click mid-flight): fly out
    else { const b = blockFor(slug, engine.modules); if (b) engine.placeAt(b); engine.setMode("page"); }
  }, [pathname, onHome, slug]);

  const arrive = useCallback(async (href: string) => {   // resolves once the router has shown href
    // the curtain covers the screen by now: start the new page at its top (not at the old page's scroll, for a frame)
    scrollTo({ top: 0, behavior: "instant" });
    router.push(href, { scroll: false });
    const until = performance.now() + 4000;
    const [path, part] = href.split("#");
    while (pathRef.current !== path && performance.now() < until) await sleep(30);
    if (part) document.getElementById(part)?.scrollIntoView({ behavior: "instant" });
  }, [router]);

  const openPage = useCallback(async (block: Block, href: string, fast: boolean) => {
    const engine = engineRef.current!, curtain = curtainRef.current!, sel = selRef.current!;
    await engine.flyTo(block, { fast });
    const r = boxOf(engine, canvasRef.current!, block);
    if (r) Object.assign(sel.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` });
    sel.dataset.on = "1";
    await sleep(reduceMotion() ? 0 : fast ? 120 : 380);   // the one stop: the lit block, held a moment
    const [dx, dy] = entrySide(block.center, block.special);
    document.documentElement.style.setProperty("--chip-dx", dx.toFixed(2));
    document.documentElement.style.setProperty("--chip-dy", dy.toFixed(2));
    if (!fast) engine.setDive(true);   // page -> page stays at one scale: no push-in as the page opens
    curtain.dataset.on = "1";
    const open = curtain.animate([
      { clipPath: r ? insetOf(r) : "inset(50%)", backgroundColor: page(.14) },
      { backgroundColor: page(.55), offset: 0.45 },
      { clipPath: "inset(0px)", backgroundColor: page(1) },
    ], { duration: fast ? 400 : 820, easing: "cubic-bezier(.75,0,.2,1)", fill: "forwards" });
    delete sel.dataset.on;
    // start the route change once the curtain is mostly paper, so the page is ready when it is full
    const arrived = sleep((fast ? 400 : 820) * 0.75).then(() => arrive(href));
    await open.finished;
    await arrived;
    document.documentElement.dataset.chipEnter = "1";
    const reveal = curtain.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fast ? 200 : 300, easing: "ease-out", fill: "forwards" });
    await reveal.finished;
    curtain.getAnimations().forEach((a) => a.cancel()); delete curtain.dataset.on;
    setTimeout(() => delete document.documentElement.dataset.chipEnter, 900);
  }, [arrive]);

  const intercept = useCallback((event: { preventDefault(): void }, href: string) => {
    const engine = engineRef.current;
    const toSlug = slugOf(href);
    if (!engine || busy.current || href.split("#")[0] === pathRef.current) return;
    const target = toSlug ? blockFor(toSlug, engine.modules) : null;
    const fromHome = slugOf(pathRef.current) === "";
    if (toSlug && !target) return;                       // a page with no place on the chip: plain navigation
    if (!toSlug && fromHome) return;
    event.preventDefault();
    busy.current = true;
    router.prefetch(href);                               // the page loads while we fly
    (async () => {
      try {
        if (target && fromHome) {
          const canvas = canvasRef.current!, scrolled = canvas.getBoundingClientRect().top;
          document.documentElement.dataset.chipFly = "1";   // the landing copy steps aside so the whole chip shows
          if (scrolled < 0 && !reduceMotion()) {            // left from further down: the stage slides back over the window
            canvas.animate([{ transform: `translateY(${scrolled}px)` }, { transform: "none" }], { duration: 640, easing: "cubic-bezier(.6,0,.2,1)" });
          }
          await openPage(target as Block, href, false);
        } else if (target) {                              // page → page: the page thins out over the chip
          engine.hold(true);
          document.documentElement.dataset.chip = "reveal";
          await openPage(target as Block, href, true);
          engine.hold(false);
        } else {                                          // page → landing: fold the page back onto its block
          const curtain = curtainRef.current!;
          const from = blockFor(slugOf(pathRef.current), engine.modules);
          engine.hold(true);
          document.documentElement.dataset.chipFly = "1";   // the landing copy waits until the camera is home
          curtain.dataset.on = "1";
          curtain.animate([{ clipPath: "inset(0px)", backgroundColor: page(1) }], { duration: 1, fill: "forwards" });
          await arrive(href);
          engine.setMode("home"); engine.setDive(false);
          const r = from ? boxOf(engine, canvasRef.current!, from) : null;
          const fold = curtain.animate([
            { clipPath: "inset(0px)", backgroundColor: page(1) },
            { clipPath: r ? insetOf(r) : "inset(50%)", backgroundColor: page(.1) },
          ], { duration: 640, easing: "cubic-bezier(.6,0,.3,1)", fill: "forwards" });
          await fold.finished;
          curtain.getAnimations().forEach((a) => a.cancel()); delete curtain.dataset.on;
          await engine.flyHome();
          engine.hold(false);
        }
      } finally {
        busy.current = false;
        delete document.documentElement.dataset.chipFly;
        const now = slugOf(pathRef.current);
        document.documentElement.dataset.chip = now === "" ? "home" : "page";
        if (now !== "") {
          // a link clicked mid-flight navigated without us: settle on wherever the visitor ended up
          const b = toSlug !== now ? blockFor(now, engine.modules) : null;
          if (b) engine.placeAt(b as Block);
          engine.setMode("page");
        } else if (toSlug) {   // they went home while we were flying to a page: fly back out
          engine.setMode("home"); engine.setDive(false);
          void engine.flyHome();
        }
      }
    })();
  }, [arrive, openPage, router]);

  const api = useMemo<ChipApi>(() => ({
    ready,
    intercept,
    hover(s) {
      const engine = engineRef.current;
      if (!engine) return;
      const b = s ? blockFor(s, engine.modules) : null;
      engine.setHover(b ? b.id : 0);
    },
    scene,
    goTo(n) { if (!busy.current) setScene(n); },
  }), [intercept, ready, scene]);

  return <ChipContext.Provider value={api}>
    <div className="chip-stage" aria-hidden="true">
      {supported !== false && <canvas ref={canvasRef} className="chip-stage__canvas" style={{ visibility: ready ? undefined : "hidden" }} />}
      {supported === false && <ChipBackdrop scene={scene} light={light} isHome={slug === ""} onReady={markReady} />}
      <div ref={selRef} className="chip-stage__sel"><i /><i /><i /><i /></div>
      <div ref={curtainRef} className="chip-stage__curtain" />
    </div>
    {children}
  </ChipContext.Provider>;
}
