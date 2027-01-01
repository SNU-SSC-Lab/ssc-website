"use server";

// Server Actions are POST-only and Next checks Origin against Host. Every change of a paper goes through this one, which
// passes the session hash to a function of ssc-db; that checks the session, the owner and the tier. A session that ran out is
// an answer here, not a way to the sign-in page: the text that somebody typed stays on the screen.

import { refresh, updateTag } from "next/cache";
import { readPaperRequest } from "@/lib/papers-model.mjs";
import { DbAuthError, DbUnavailableError } from "@/lib/server/db";
import { PAPERS_TAG, paperWrite, type PaperAnswer, type PaperRequest } from "@/lib/server/papers-db";
import { sessionHash } from "@/lib/server/session";

export async function paperAction(asked: PaperRequest): Promise<PaperAnswer> {
  const request = readPaperRequest(asked);
  if (!request) return { result: "invalid" };
  const hash = await sessionHash();
  if (!hash) return { result: "signed_out" };
  let answer: PaperAnswer;
  try {
    answer = await paperWrite(hash, ...request);
  } catch (error) {
    if (error instanceof DbAuthError) return { result: "signed_out" };
    if (!(error instanceof DbUnavailableError)) throw error;
    return { result: error.code ? "db_error" : "unreachable" };
  }
  if (asked.do === "upload") return answer;                                // the page changes once the file is there
  if (["update", "state", "take_down"].includes(asked.do)) updateTag(PAPERS_TAG);
  refresh();                                                               // after a refusal too: the page may be older than the DB
  return answer;
}
