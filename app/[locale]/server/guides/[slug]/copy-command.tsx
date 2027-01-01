"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./guide.module.css";

type Words = { copy: string; copied: string; copyFailed: string };

/** A command of the terminal. A press copies it, or marks it where the browser does not allow that. */
export function CopyCommand({ command, words }: { command: string; words: Words }) {
  const [state, setState] = useState<"copy" | "copied" | "copyFailed">("copy");
  const code = useRef<HTMLElement>(null);
  useEffect(() => {
    if (state === "copy") return;
    const timer = window.setTimeout(() => setState("copy"), 2500);
    return () => window.clearTimeout(timer);
  }, [state]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setState("copied");
    } catch {
      window.getSelection()?.selectAllChildren(code.current!);
      setState("copyFailed");
    }
  }
  return <button type="button" className={styles.command} onClick={copy}><code ref={code}>{command}</code><span role="status">{words[state]}</span></button>;
}
