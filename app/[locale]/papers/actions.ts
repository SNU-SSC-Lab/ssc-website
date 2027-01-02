"use server";

// Server Actions are POST-only and Next checks Origin against Host. Every change of a paper goes through this one, which
// passes the session hash to a function of ssc-db; that checks the session, the owner and the tier. A session that ran out is
// an answer here, not a way to the sign-in page: the text that somebody typed stays on the screen.

import { refresh, updateTag } from "next/cache";
import { readPaperRequest } from "@/lib/papers-model.mjs";
import { DbAuthError, DbUnavailableError } from "@/lib/server/db";
import { PAPERS_TAG, paperWrite, type PaperAnswer, type PaperRequest } from "@/lib/server/papers-db";
import { sessionHash } from "@/lib/server/session";

// about what was typed, not about the paper: reading the page again would change nothing, and while the database is going
// away it would take the form and the text in it from the screen
const ONLY_INPUT = ["bad_request", "limit_reached", "incomplete", "id_conflict", "reason_required"];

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
  if (["update", "state", "delete", "take_down"].includes(asked.do)) updateTag(PAPERS_TAG);
  if (!ONLY_INPUT.includes(answer.result)) refresh();                      // after not_found and the like too: the page may be older than the DB
  return answer;
}
