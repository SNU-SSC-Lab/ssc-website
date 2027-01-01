"use client";

import { useId, useState, type FormEvent } from "react";
import styles from "@/components/papers.module.css";
import { PaperNotice, askPaper, isDone } from "@/components/paper-notice";
import type { PapersCopy } from "@/lib/papers-copy";
import { timeOf } from "@/lib/papers-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { PaperAnswer, PaperComment, PaperThread } from "@/lib/server/papers-db";

type Place = { words: PapersCopy; locale: string; paper: number };

/** A comment or, with `parent`, an answer. Its ID stays the same until it is there, so that sending twice writes once. */
export function CommentForm({ words, locale, paper, parent = null, label, onDone, onCancel }: Place & { parent?: string | null; label: string; onDone?: () => void; onCancel?: () => void }) {
  const { comments: copy } = words, field = useId();
  const [text, setText] = useState(""), [id, setId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [refusal, setRefusal] = useState<PaperAnswer | null>(null);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    const mine = id ?? crypto.randomUUID();
    setId(mine); setBusy(true); setRefusal(null);
    const answer = await askPaper({ do: "comment", paper, id: mine, text, parent });
    setBusy(false);
    if (isDone(answer)) { setText(""); setId(null); onDone?.(); return; }
    if (answer.result === "id_conflict") setId(null);
    setRefusal(answer);
  }
  return <form className={styles.write} onSubmit={send}>
    <label htmlFor={field}>{label}</label>
    <textarea id={field} className="st-field" rows={2} maxLength={2000} required autoFocus={Boolean(parent)} placeholder={copy.placeholder} value={text} onChange={(event) => setText(event.target.value)} />
    {refusal && <PaperNotice words={words} locale={locale} answer={refusal} />}
    <span className={styles.buttons}>
      {onCancel && <button type="button" className="st-btn st-btn--small" onClick={onCancel}>{copy.cancel}</button>}
      <button type="submit" className="st-btn st-btn--small st-btn--primary" aria-disabled={busy}>{copy.send}</button>
    </span>
  </form>;
}

/** The comments of a paper, for members. The database sends them, and says which of them the reader may delete. */
export function PaperComments({ words, locale, paper, name, threads, isOpen }: Place & { name: string; threads: PaperThread[]; isOpen: boolean }) {
  const { comments: copy } = words;
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const count = threads.reduce((n, thread) => n + (thread.deleted ? 0 : 1) + thread.replies.length, 0);
  const place = { words, locale, paper };
  return <section className="st-sheet" aria-labelledby="comments-title">
    <h2 id="comments-title" className={styles.small}>{fill(copy.titleCount, { n: count })}</h2>
    {isOpen ? <CommentForm {...place} label={fill(copy.writeAs, { name })} /> : <p className={styles.gone}>{copy.closed}</p>}
    {threads.length === 0 && isOpen && <p className={styles.gone}>{copy.empty}</p>}
    <ol className={styles.threads}>{threads.map((thread) => <li key={thread.id}>
      <Comment {...place} comment={thread} onReply={isOpen && !thread.deleted ? () => setReplyTo(thread.id) : undefined} />
      {thread.replies.length > 0 && <ol>{thread.replies.map((reply) => <li key={reply.id}><Comment {...place} comment={reply} /></li>)}</ol>}
      {replyTo === thread.id && <CommentForm {...place} parent={thread.id} label={fill(copy.replyTo, { name: thread.name ?? copy.nameless })}
        onDone={() => setReplyTo(null)} onCancel={() => setReplyTo(null)} />}
    </li>)}</ol>
  </section>;
}

function Comment({ words, locale, comment, onReply }: Place & { comment: PaperComment; onReply?: () => void }) {
  const { comments: copy } = words;
  const [step, setStep] = useState<"asked" | "busy" | PaperAnswer | null>(null);
  async function remove() {
    setStep("busy");
    const answer = await askPaper({ do: "uncomment", id: comment.id });
    setStep(isDone(answer) ? null : answer);
  }
  if (comment.deleted) return <div className={styles.comment}><p className={styles.gone}>{copy.deleted}</p></div>;
  return <article className={styles.comment} id={`comment-${comment.id}`}>
    <p className={styles.who}>
      <b>{comment.name || copy.nameless}</b>
      {comment.by_owner && <span className="st-tag" data-tone="poster">{copy.author}</span>}
      <time dateTime={comment.at}>{timeOf(comment.at)}</time>
    </p>
    <p>{comment.text}</p>
    {step === "asked" || step === "busy" ? <div className={styles.sure} role="group" aria-label={copy.delete}>
      <p>{copy.confirmDelete}</p>
      <span className={styles.buttons}>
        <button type="button" className="st-btn st-btn--small st-btn--primary" aria-disabled={step === "busy"} onClick={() => step === "asked" && remove()}>{copy.delete}</button>
        <button type="button" className="st-btn st-btn--small" onClick={() => setStep(null)}>{copy.cancel}</button>
      </span>
    </div> : <>
      {onReply && <button type="button" className={styles.quiet} onClick={onReply}>{copy.reply}</button>}
      {comment.can_delete && <button type="button" className={styles.quiet} onClick={() => setStep("asked")}>{copy.delete}</button>}
      {step && <PaperNotice words={words} locale={locale} answer={step} />}
    </>}
  </article>;
}
