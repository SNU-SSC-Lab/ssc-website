"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./guide.module.css";

type Step = { id: string; name: string; title: string; body: ReactNode };

/** The steps as a list, and the picked one beside it. The address of a step (#takeover) picks it, and a press sets it. */
export function Steps({ steps }: { steps: Step[] }) {
  const [picked, setPicked] = useState(steps[0]?.id);
  const pane = useRef<HTMLDivElement>(null);
  const cause = useRef<"press" | "address" | null>(null);

  useEffect(() => {
    const follow = () => { const id = window.location.hash.slice(1); if (steps.some((step) => step.id === id)) setPicked(id); };
    const change = () => { cause.current = "address"; follow(); };
    follow();                                                              // GuideHash then scrolls to it
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, [steps]);

  // A hidden step has no place to scroll to, so the page goes there once it shows. After a press only where the step
  // stands under the list, out of sight.
  useEffect(() => {
    const why = cause.current;
    cause.current = null;
    if (why === "address" || (why === "press" && pane.current!.getBoundingClientRect().top > window.innerHeight - 160)) document.getElementById(picked)?.scrollIntoView({ block: "start" });
  }, [picked]);

  return <div className={styles.steps}>
    <ol>{steps.map(({ id, name }, i) => <li key={id}>
      <button type="button" className="st-line" aria-pressed={id === picked} onClick={() => {
        cause.current = "press";
        setPicked(id);
        window.history.replaceState(null, "", `#${id}`);
      }}><span>{i + 1}</span><b>{name}</b></button>
    </li>)}</ol>
    <div ref={pane} aria-live="polite">{steps.map(({ id, title, body }) => <section key={id} className={styles.step} aria-labelledby={id} hidden={id !== picked}>
      <h3 id={id}>{title}</h3>
      {body}
    </section>)}</div>
  </div>;
}
