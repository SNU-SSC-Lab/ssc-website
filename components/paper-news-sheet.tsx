import Link from "next/link";
import { Suspense } from "react";
import styles from "@/components/my-papers.module.css";
import { papersCopy } from "@/lib/papers-copy";
import { DbAuthError, DbUnavailableError } from "@/lib/server/db";
import { myPapersNow, papersProblem } from "@/lib/server/papers-db";
import type { Locale } from "@/lib/site-data";

/** The new comments on my papers, as one sheet of the member home. Its title is there at once, and its trouble is its own. */
export function PaperNewsSheet({ locale }: { locale: Locale }) {
  const { mine } = papersCopy[locale];
  return <section className={`st-sheet ${styles.plain}`} aria-labelledby="paper-news-title">
    <div className={styles.head}>
      <h2 id="paper-news-title">{mine.news}</h2>
      <Link className={styles.more} prefetch={false} href={`/${locale}/server/papers`} aria-label={`${mine.news} ${mine.all}`}>{mine.all} →</Link>
    </div>
    <Suspense><News locale={locale} /></Suspense>
  </section>;
}

async function News({ locale }: { locale: Locale }) {
  const { mine, comments } = papersCopy[locale];
  let answer;
  try {
    answer = await myPapersNow();
  } catch (error) {
    if (!(error instanceof DbUnavailableError || error instanceof DbAuthError)) throw error;
    return <p className={styles.muted} role="status">{papersProblem(locale, error.code)}</p>;
  }
  if (!answer?.new_comments.length) return <p className={styles.muted}>{mine.noNewComments}</p>;
  return <ul className={styles.news}>{answer.new_comments.slice(0, 2).map((comment) => <li key={comment.id}>
    <Link prefetch={false} href={`/${locale}/papers/${comment.paper_id}#comment-${comment.id}`}>
      <b>{comment.name || comments.nameless}</b> <span>· {comment.paper_title ?? mine.untitled}</span><br />{comment.text}
    </Link>
  </li>)}</ul>;
}
