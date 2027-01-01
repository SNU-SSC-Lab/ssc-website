"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import styles from "@/components/my-papers.module.css";
import { CommentForm } from "@/components/paper-comments";
import { PaperForm } from "@/components/paper-form";
import { PaperNotice, askPaper, isDone } from "@/components/paper-notice";
import { PaperThumb } from "@/components/paper-thumb";
import type { PapersCopy } from "@/lib/papers-copy";
import { dotted, thumbOf, timeOf, titleOf, venuesOf } from "@/lib/papers-model.mjs";
import { fill } from "@/lib/reserve-copy";
import type { NewComment, Paper, PaperAnswer, PaperVisibility } from "@/lib/server/papers-db";
import type { Locale } from "@/lib/site-data";

type Place = { words: PapersCopy; locale: Locale };
type Editing = { paper: Paper | null } | null;

/** My papers and the new comments on them, and the form over both. The address says only which form is open at first. */
export function MyPapers({ words, locale, papers, newComments, newCount, first }: Place & { papers: Paper[]; newComments: NewComment[]; newCount: number; first: number | "new" | null }) {
  const { mine: copy, form } = words;
  const [editing, setEditing] = useState<Editing>(() => {
    const paper = papers.find(({ id, state }) => id === first && state !== "taken_down");
    return first === "new" ? { paper: null } : paper ? { paper } : null;
  });
  const [done, setDone] = useState(""), said = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (done) said.current?.focus(); }, [done]);           // the form is gone, and its button with it
  const edit = (paper: Paper | null) => { setDone(""); setEditing({ paper }); };
  return <>
    <p ref={said} tabIndex={-1} className={done ? `st-note ${styles.done}` : "sr-only"} data-tone="ok" role="status">{done}</p>
    {editing && <PaperForm key={editing.paper?.id ?? "new"} words={words} locale={locale} paper={papers.find(({ id }) => id === editing.paper?.id) ?? editing.paper} onClose={() => setEditing(null)}
      onDone={(state, hasNewFiles) => { setEditing(null); setDone([form.done[state], hasNewFiles && form.doneFiles].filter(Boolean).join(" ")); }} />}
    <div className={styles.columns}>
      <section className="st-sheet" aria-labelledby="mine-title">
        <div className={styles.head}>
          <h2 id="mine-title">{copy.papers}</h2>
          <button type="button" className="st-btn st-btn--primary" disabled={editing !== null} onClick={() => edit(null)}>{words.register}</button>
        </div>
        {papers.length === 0 && <p className={styles.muted}>{copy.none}</p>}
        <ul className={styles.papers}>{papers.map((paper) => <MyPaper key={paper.id} words={words} locale={locale} paper={paper} onEdit={editing ? null : () => edit(paper)} />)}</ul>
      </section>
      <NewComments words={words} locale={locale} comments={newComments} count={newCount} />
    </div>
  </>;
}

function MyPaper({ words, locale, paper, onEdit }: Place & { paper: Paper; onEdit: (() => void) | null }) {
  const { mine: copy } = words, { state, missing } = paper;
  const [busy, setBusy] = useState(false), [isAsked, setAsked] = useState(false), [refusal, setRefusal] = useState<PaperAnswer | null>(null);
  async function ask(request: Parameters<typeof askPaper>[0]) {
    if (busy) return;
    setBusy(true); setRefusal(null);
    const answer = await askPaper(request);
    setBusy(false);
    if (!isDone(answer)) setRefusal(answer);
  }
  const show = (to: PaperVisibility, label: string) => <button type="button" className="st-btn st-btn--small" aria-disabled={busy} onClick={() => ask({ do: "state", paper: paper.id, state: to })}>{label}</button>;
  const files = Object.values(paper.files).filter((file) => file !== null);
  const facts = [venuesOf(paper, locale)[0], dotted(paper.happened_on)].filter(Boolean).join(" · ");
  const isComplete = missing?.length === 0;
  return <li className={styles.paper}>
    <Link className={styles.picture} prefetch={false} href={`/${locale}/papers/${paper.id}`} tabIndex={-1} aria-hidden="true"><PaperThumb src={thumbOf(paper)} none={words.list.noThumb} /></Link>
    <div>
      <p className={styles.tags}>
        <span className="st-tag" data-tone={paper.kind}>{words.kinds[paper.kind]}</span>
        <span className="st-tag" data-tone={state === "draft" || state === "taken_down" ? "warn" : undefined}>{words.states[state]}</span>
      </p>
      <h3><Link prefetch={false} href={`/${locale}/papers/${paper.id}`}>{titleOf(paper, locale) ?? copy.untitled}</Link></h3>
      {facts && <p className={styles.muted}>{facts}</p>}
      {state === "taken_down" ? <p className={styles.muted}>{fill(copy.takenDown, { reason: paper.taken_down_reason ?? "" })}</p>
        : missing && missing.length > 0 ? <p className={styles.muted}>{fill(copy.missing, { items: missing.map((name) => words.missing[name]).join(", ") })}</p>
          : state === "draft" && <p className={styles.muted}>{copy.ready}</p>}
      {files.some(({ ready }) => !ready) && <p className={styles.muted}>{copy.pending}</p>}
      {isAsked ? <div className={styles.sure} role="group" aria-label={copy.delete}>
        <p>{copy.confirmDelete}</p>
        <div className={styles.buttons}>
          <button type="button" className="st-btn st-btn--small st-btn--primary" aria-disabled={busy} onClick={() => ask({ do: "delete", paper: paper.id })}>{copy.delete}</button>
          <button type="button" className="st-btn st-btn--small" onClick={() => setAsked(false)}>{copy.cancel}</button>
        </div>
      </div> : <div className={styles.buttons}>
        {state !== "taken_down" && <button type="button" className="st-btn st-btn--small" disabled={!onEdit} onClick={onEdit ?? undefined}>{state === "draft" ? copy.goOn : copy.edit}</button>}
        {(state === "members" || state === "public") && <button type="button" className="st-btn st-btn--small" disabled={!onEdit}
          onClick={() => { onEdit?.(); setTimeout(() => document.getElementById("paper-files")?.scrollIntoView(), 50); }}>{copy.files}</button>}
        {state === "public" && show("members", copy.toMembers)}
        {state === "draft" && isComplete && show("members", copy.publishMembers)}
        {(state === "members" || state === "draft" && isComplete) && show("public", copy.toPublic)}
        {(state === "draft" || state === "taken_down") && <button type="button" className="st-btn st-btn--small" disabled={!onEdit} onClick={() => setAsked(true)}>{copy.delete}</button>}
      </div>}
      {refusal && <PaperNotice words={words} locale={locale} answer={refusal} />}
    </div>
  </li>;
}

function NewComments({ words, locale, comments, count }: Place & { comments: NewComment[]; count: number }) {
  const { mine: copy, comments: say } = words;
  const [replyTo, setReplyTo] = useState<string | null>(null), [refusal, setRefusal] = useState<PaperAnswer | null>(null), [busy, setBusy] = useState(false);
  async function read(id: string | null) {
    if (busy) return;
    setBusy(true);
    const answer = await askPaper({ do: "read", id });
    setBusy(false); setRefusal(isDone(answer) ? null : answer);
  }
  return <section className="st-sheet" aria-labelledby="new-comments-title">
    <div className={styles.head}>
      <h2 id="new-comments-title">{count ? fill(copy.newCommentsCount, { n: count }) : copy.newComments}</h2>
      {count > 0 && <button type="button" className="st-btn st-btn--small" aria-disabled={busy} onClick={() => read(null)}>{copy.allRead}</button>}
    </div>
    {refusal && <PaperNotice words={words} locale={locale} answer={refusal} />}
    {count === 0 && <p className={styles.muted}>{copy.noNewComments}</p>}
    <ul className={styles.comments}>{comments.map((comment) => <li key={comment.id}>
      <p className={styles.who}><i aria-hidden="true" /><b>{comment.name || say.nameless}</b>
        <Link prefetch={false} href={`/${locale}/papers/${comment.paper_id}#comment-${comment.id}`}>{comment.paper_title ?? copy.untitled}</Link><time dateTime={comment.at}>{timeOf(comment.at)}</time></p>
      <p className={styles.said}>{comment.text}</p>
      {replyTo === comment.id
        // the database takes one level of answers: an answer to an answer goes under the comment that began it
        ? <CommentForm words={words} locale={locale} paper={comment.paper_id} parent={comment.parent_id ?? comment.id} label={fill(say.replyTo, { name: comment.name || say.nameless })}
          onDone={() => setReplyTo(null)} onCancel={() => setReplyTo(null)} />
        : <div className={styles.buttons}>
          <button type="button" className="st-btn st-btn--small" onClick={() => setReplyTo(comment.id)}>{say.reply}</button>
          <button type="button" className="st-btn st-btn--small" aria-disabled={busy} onClick={() => read(comment.id)}>{copy.read}</button>
        </div>}
    </li>)}</ul>
    {count > comments.length && <p className={styles.muted}>{fill(copy.moreComments, { n: comments.length })}</p>}
  </section>;
}
