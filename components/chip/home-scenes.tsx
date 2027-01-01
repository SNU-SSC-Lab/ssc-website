"use client";

import { useEffect, useEffectEvent, useRef, type ReactNode, type TouchEvent } from "react";
import { useChip } from "@/components/chip/chip-stage";
import { sceneMs } from "@/components/chip/use-story";
import { keyStep, restingWheel, sceneAfter, sceneBy, swipeStep, wheelStep } from "@/lib/chip/scenes.mjs";

type Four<T> = readonly [T, T, T, T];
export type SceneLabels = { region: string; previous: string; next: string; names: Four<{ name: string; note?: string }> };

const LINE_PX = 16;   // Firefox counts a mouse wheel in lines

/** The first screen: four scenes side by side over the chip. The page itself scrolls as any other; the scenes move with
 *  the ← → buttons, their names on the rail, the arrow keys, a sideways wheel and a swipe. */
export function HomeScenes({ labels, scenes }: { labels: SceneLabels; scenes: Four<ReactNode> }) {
  const { scene, goTo } = useChip();
  const root = useRef<HTMLElement>(null);
  const wheel = useRef(restingWheel);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const step = keyStep(e), at = e.target;
    if (!step || root.current!.getBoundingClientRect().bottom < 200) return;   // scrolled away: nothing to see change
    if (at instanceof HTMLElement && (at.isContentEditable || at.closest("input,textarea,select"))) return;
    goTo(sceneBy(scene, step));
  });
  const onWheel = useEffectEvent((e: WheelEvent) => {
    if (e.ctrlKey) return;
    const px = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE_PX : 1;
    const r = wheelStep(wheel.current, { dx: e.deltaX * px, dy: e.deltaY * px, now: e.timeStamp }, sceneMs());
    wheel.current = r.wheel;
    if (!r.sideways) return;
    e.preventDefault();   // else a trackpad leaves the page: a sideways swipe is the browser's back and forward
    if (r.step) goTo(sceneBy(scene, r.step));
  });
  useEffect(() => {
    const el = root.current!;
    const key = (e: KeyboardEvent) => onKey(e), turn = (e: WheelEvent) => onWheel(e);
    window.addEventListener("keydown", key);
    el.addEventListener("wheel", turn, { passive: false });
    return () => { window.removeEventListener("keydown", key); el.removeEventListener("wheel", turn); };
  }, []);

  const onTouchStart = (e: TouchEvent) => { touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; };
  const onTouchEnd = (e: TouchEvent) => {
    const from = touch.current, to = e.changedTouches[0];
    touch.current = null;
    const step = from ? swipeStep(to.clientX - from.x, to.clientY - from.y) : 0;
    if (step) goTo(sceneBy(scene, step));
  };

  return <section ref={root} className="chip-first" aria-roledescription="carousel" aria-label={labels.region} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
    <div className="chip-shade" aria-hidden="true" />
    <div className="chip-track" style={{ transform: `translateX(${scene * -100}%)` }}>
      {scenes.map((panel, i) => <div key={i} className="chip-panel" role="group" aria-roledescription="slide" aria-label={labels.names[i].name} data-on={i === scene || undefined}>
        <div className="chip-panel__in">{panel}</div>
      </div>)}
    </div>
    <div className="chip-rail">
      <button type="button" className="chip-rail__go" aria-label={labels.previous} onClick={() => goTo(sceneBy(scene, -1))}>←</button>
      <div className="chip-rail__stops">
        {labels.names.map(({ name, note }, i) => <button key={name} type="button" aria-current={i === scene ? "step" : undefined} onClick={() => goTo(i)}>
          {name}{note && <small> {note}</small>}
        </button>)}
      </div>
      <button type="button" className="chip-rail__go chip-rail__go--next" aria-label={labels.next} onClick={() => goTo(sceneAfter(scene))}>→</button>
    </div>
  </section>;
}
