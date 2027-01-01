"use client";

import { paperAction } from "@/app/[locale]/papers/actions";
import type { PapersCopy } from "@/lib/papers-copy";
import { fill } from "@/lib/reserve-copy";
import type { PaperAnswer, PaperRequest } from "@/lib/server/papers-db";

const DONE = new Set(["ok", "created", "updated", "unchanged", "deleted", "added", "saved", "restored"]);
export const isDone = ({ result }: PaperAnswer) => DONE.has(result);

/** Asks the site to change something. No answer at all is an answer too: the same request can go again. */
export async function askPaper(request: PaperRequest): Promise<PaperAnswer> {
  try {
    return await paperAction(request);
  } catch {
    return { result: "unreachable" };
  }
}

// With this limit storage_full is about the files of everyone that wait for the disk, not about this member's own.
const QUEUE_BYTES = 2 ** 30;

/** Why something was refused, in words. */
export function refusalText(words: PapersCopy, { result, field, missing, limit }: PaperAnswer) {
  if (result === "bad_request" && field && Object.hasOwn(words.rules, field)) return words.rules[field];
  const why = result === "storage_full" && limit === QUEUE_BYTES ? "storage_queue" : result;
  const text = Object.hasOwn(words.results, why) ? words.results[why] : words.results.db_error;
  return fill(text, { items: (missing ?? []).map((name) => words.missing[name]).join(", "), limit: limit ? `${Math.round(limit / 2 ** 20)} MB` : "" });
}

/** A refusal where it happened. A session that ran out is renewed in a new tab, so that nothing typed here is lost. */
export function PaperNotice({ words, locale, answer, children }: { words: PapersCopy; locale: string; answer: PaperAnswer; children?: React.ReactNode }) {
  return <p className="st-note" role="alert">
    {refusalText(words, answer)}{children}
    {answer.result === "signed_out" && <> <a href={`/${locale}/server`} target="_blank" rel="noopener"><u>{words.signInAgain}</u></a></>}
  </p>;
}
