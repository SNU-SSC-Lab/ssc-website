"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import styles from "./help-tip.module.css";

/** As in the site menu: a pointer that slips out on its way into the bubble does not close it. */
const GRACE_MS = 250;
const SCREEN_EDGE = 8;

type HelpTipProps = { label: string; text: string; more: string; href: string };

/** A round "i" next to a word, which says in one or two lines what the word means and leads to the guide.
 *  Stands beside a heading or a label, not inside: a name that ends in "i" reads badly. */
export function HelpTip({ label, text, more, href }: HelpTipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const closing = useRef<number | undefined>(undefined);
  const fromPointer = useRef(false);
  const hovered = useRef(false); // opened by a mouse that only passed over: its first click keeps the bubble

  const show = () => { window.clearTimeout(closing.current); setOpen(true); };
  const press = () => {
    const keep = !open || hovered.current;
    hovered.current = false;
    window.clearTimeout(closing.current);
    setOpen(keep);
  };
  const leave = () => { window.clearTimeout(closing.current); closing.current = window.setTimeout(() => setOpen(false), GRACE_MS); };

  useEffect(() => {
    if (!open) { hovered.current = false; return; }
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (bubble.current?.contains(document.activeElement)) button.current?.focus(); // else the focus is lost with the link
      setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !box.current || !bubble.current) return;
    const at = box.current.getBoundingClientRect(), { width, height } = bubble.current.getBoundingClientRect();
    const last = document.documentElement.clientWidth - SCREEN_EDGE - width;
    bubble.current.style.left = `${Math.max(SCREEN_EDGE, Math.min(at.left - 12, last)) - at.left}px`;
    const below = window.innerHeight - at.bottom;
    bubble.current.toggleAttribute("data-above", below < height && at.top > below);
  }, [open]);

  return <span ref={box} className={styles.tip}
               onPointerEnter={(event) => { if (event.pointerType === "mouse") { hovered.current ||= !open; show(); } }}
               onPointerLeave={(event) => { if (event.pointerType === "mouse") leave(); }}
               onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button ref={button} type="button" className={styles.icon} aria-label={label} aria-expanded={open} aria-describedby={id}
            onPointerDown={() => { fromPointer.current = true; }}
            onClick={() => { fromPointer.current = false; press(); }}
            onFocus={(event) => {
              if (fromPointer.current) { fromPointer.current = false; return; }
              if (event.currentTarget.matches(":focus-visible")) show();
            }}>i</button>
    {/* tabIndex: a press on the text keeps the focus inside, so it does not close the bubble */}
    <span ref={bubble} className={styles.bubble} hidden={!open} tabIndex={-1}>
      <span className={styles.card}>
        <span id={id}>{text}</span>
        {/* a new tab, because what is already chosen on this page would be lost */}
        <a href={href} target="_blank" rel="noopener">{more}</a>
      </span>
    </span>
  </span>;
}
