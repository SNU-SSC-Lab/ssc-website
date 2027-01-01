"use client";

import { useState } from "react";
import styles from "./me.module.css";

type Props = { form: string; href: string | null; words: { button: string; open: string; copied: string; failed: string } };

/** Copies the form and opens the conversation on Slack, which cannot be filled from outside. */
export function ReportButton({ form, href, words }: Props) {
  const [state, setState] = useState<"copied" | "failed" | null>(null);
  async function copy() {
    // the browser and the size of the window are what one asks back for first
    const text = `${form}\n(${navigator.userAgent}, ${window.innerWidth}×${window.innerHeight})`;
    let done: "copied" | "failed" = "copied";
    try { await navigator.clipboard.writeText(text); } catch { done = "failed"; }
    setState(done);
    // only now: a page that lost the focus may not copy. A browser that stops a window this late still shows the link
    if (href && done === "copied") window.open(href, "_blank", "noopener");
  }
  return <>
    <button type="button" className="st-btn" onClick={copy}>{words.button}</button>
    <p className={styles.said} role="status">{state && words[state]}{state && href && <> <a href={href} target="_blank" rel="noopener">{words.open}</a></>}</p>
    {state === "failed" && <pre className={styles.form}>{form}</pre>}
  </>;
}
