"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import styles from "@/components/papers.module.css";
import { PaperNotice, askPaper, isDone } from "@/components/paper-notice";
import type { PapersCopy } from "@/lib/papers-copy";
import type { PaperAnswer } from "@/lib/server/papers-db";

/** What an organizer can do with anybody's paper: take it down, give it back as a draft, or delete what was taken down. */
export function PaperOperator({ words, locale, paper, isDown }: { words: PapersCopy; locale: string; paper: number; isDown: boolean }) {
  const { operator: copy } = words, router = useRouter();
  const [open, setOpen] = useState<"move" | "delete" | null>(null), [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false), [refusal, setRefusal] = useState<PaperAnswer | null>(null);
  const move = isDown ? { label: copy.restore, note: copy.restoreNote } : { label: copy.takeDown, note: copy.takeDownNote };
  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setRefusal(null);
    const answer = await askPaper(open === "delete" ? { do: "delete", paper } : { do: "take_down", paper, down: !isDown, reason });
    setBusy(false);
    if (!isDone(answer) && answer.result !== "taken_down") return setRefusal(answer);
    if (open === "delete") return router.replace(`/${locale}/server/papers`);
    setOpen(null); setReason("");
  }
  return <section className="st-sheet" aria-labelledby="operator-title">
    <h2 id="operator-title" className={styles.small}>{copy.title}</h2>
    {!open && <span className={styles.buttons}>
      <button type="button" className="st-btn st-btn--small" onClick={() => setOpen("move")}>{move.label}</button>
      {isDown && <button type="button" className="st-btn st-btn--small" onClick={() => setOpen("delete")}>{copy.delete}</button>}
    </span>}
    {open && <form className={styles.sure} onSubmit={send}>
      <p>{open === "delete" ? copy.deleteNote : move.note}</p>
      {open === "move" && <label>{copy.reason}<textarea className="st-field" rows={2} maxLength={500} required autoFocus value={reason} onChange={(event) => setReason(event.target.value)} /></label>}
      {refusal && <PaperNotice words={words} locale={locale} answer={refusal} />}
      <span className={styles.buttons}>
        <button type="submit" className="st-btn st-btn--small st-btn--primary" aria-disabled={busy}>{open === "delete" ? copy.delete : move.label}</button>
        <button type="button" className="st-btn st-btn--small" onClick={() => { setOpen(null); setRefusal(null); }}>{copy.cancel}</button>
      </span>
    </form>}
  </section>;
}
