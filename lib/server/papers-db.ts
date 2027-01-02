import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { forVisitor, isNotThere, thumbOf, titleOf, venuesOf } from "@/lib/papers-model.mjs";
import { papersCopy } from "@/lib/papers-copy";
import { dbProblem } from "@/lib/portal-copy";
import { DbUnavailableError, askingClient, byteaHex, isOwnerOrAbove, rpc, type SessionMember } from "@/lib/server/db";
import type { Read } from "@/lib/server/records-db";
import { currentMember, sessionHash } from "@/lib/server/session";
import type { Locale } from "@/lib/site-data";

// Papers, posters and reports (ssc-db migration 0013, SPEC-0007). ssc-db decides who sees and changes what: a paper that
// the caller may not see and one that does not exist are the same answer.

export type PaperKind = "paper" | "poster" | "report";
/** What the member of a paper chooses. */
export type PaperVisibility = "draft" | "members" | "public";
export type PaperState = PaperVisibility | "taken_down";
export type PaperSlot = "pdf" | "page" | "thumbnail";
export type Missing = "title" | "authors" | "happened_on" | "pdf" | "page";
/** `ready`: it lies on the disk of the files server and can be opened. */
export type PaperFile = { sha256: string; name: string; media_type: string; bytes: number; ready: boolean };

export type Paper = {
  id: number;
  kind: PaperKind;
  state: PaperState;
  title: string | null;
  title_en: string | null;
  authors: string | null;
  venues: string[];
  venues_en: string[];
  happened_on: string | null;
  background: string | null;
  facts: { label: string; value: string }[];
  project: string | null;
  files: Record<PaperSlot, PaperFile | null>;
  mine: boolean;
  /** Null for a visitor, like the count. */
  owner_name: string | null;
  comment_count: number | null;
  /** Only for the member of the paper and for operators. */
  missing: Missing[] | null;
  taken_down_reason: string | null;
};

export type PaperComment = {
  id: string;
  /** Null, like the text, when it was deleted and only its answers are left. */
  name: string | null;
  text: string | null;
  at: string;
  by_owner: boolean;
  mine: boolean;
  can_delete: boolean;
  deleted: boolean;
};
export type PaperThread = PaperComment & { replies: PaperComment[] };

export type NewComment = { id: string; paper_id: number; paper_title: string | null; parent_id: string | null; name: string; text: string; at: string };
export type MyComment = Pick<NewComment, "id" | "paper_id" | "paper_title" | "text" | "at">;
export type MyPapers = {
  result: "ok";
  papers: Paper[];
  new_comment_count: number;
  new_comments: NewComment[];
  my_comments: MyComment[];
  stored_bytes: number;
  stored_limit: number;
};

/** All ten go along every time. An empty text stands for nothing. */
export type PaperFields = {
  kind: string;
  title: string;
  title_en: string;
  authors: string;
  venues: string[];
  venues_en: string[];
  happened_on: string;
  background: string;
  facts: { label: string; value: string }[];
  project: string;
};

export type PaperRequest =
  | { do: "create"; request: string; fields: PaperFields }
  | { do: "update"; paper: number; fields: PaperFields }
  | { do: "state"; paper: number; state: PaperVisibility }
  | { do: "delete"; paper: number }
  | { do: "upload"; paper: number; slot: PaperSlot; name: string; sha256: string; bytes: number }
  | { do: "comment"; paper: number; id: string; text: string; parent: string | null }
  | { do: "uncomment"; id: string }
  | { do: "read"; id: string | null }
  | { do: "take_down"; paper: number; down: boolean; reason: string };

/** What the database said, or signed_out, invalid, db_error and unreachable from the site. */
export type PaperAnswer = {
  result: string;
  id?: number;
  field?: string;
  missing?: Missing[];
  limit?: number;
  part_bytes?: number;
  parts?: number;
  received?: number[];
};

const token = (hash: Buffer | null) => hash && byteaHex(hash);

/** Reads for a page that visitors see too: a database that is away or has no papers yet is an answer, not an error page. */
async function read<T>(ask: Promise<T>): Promise<Read<T>> {
  try {
    return { data: await ask };
  } catch (error) {
    if (error instanceof DbUnavailableError) return { data: null, code: error.code };
    throw error;
  }
}

/** Why there is nothing: the papers are being prepared, the database is away, or it reported an error. */
export const papersProblem = (locale: Locale, code: string | null | undefined) =>
  isNotThere(code) ? papersCopy[locale].notYet : dbProblem(locale, code, papersCopy[locale].dbDown);

/** Who looks at a page for everybody. `data` is null for a visitor and a session that ran out; with a `code` the database did not say. */
const asker = cache(() => read(currentMember()));
const viewer = async (): Promise<SessionMember | null> => (await asker()).data;

type Papers = { result: "ok"; total: number; papers: Paper[] };
type OnePaper = { result: "ok"; paper: Paper; comments: PaperThread[] | null } | { result: "not_found" };
type Asking = { client?: string | null };

const webPapers = (hash: Buffer | null, { kind, state = null, page = 1 }: { kind: PaperKind | null; state?: PaperState | null; page?: number }, asking?: Asking) =>
  rpc<Papers>("web_papers", { p_token_hash: token(hash), p_kind: kind, p_state: state, p_page: page }, asking);
const webPaper = (hash: Buffer | null, id: number, asking?: Asking) => rpc<OnePaper>("web_paper", { p_paper: id, p_token_hash: token(hash) }, asking);

/** updateTag(PAPERS_TAG) after a change, so that a paper that was taken back leaves what is kept at once. */
export const PAPERS_TAG = "papers";
const KEPT_MS = 60_000;

/** Carries an answer past the cache, which keeps no errors. Otherwise made-up numbers would fill it. */
class NotKept extends Error {
  constructor(readonly answer: unknown) { super("nothing there"); }
}

/**
 * Everybody without a session gets the same answer, so it is asked once a minute and not for every visitor. The minute is
 * in the key, because the cache would hand an answer that is over to the first who comes, however old it is.
 */
async function forVisitors<T>(key: (string | number | null)[], isThere: (answer: T) => boolean, ask: (asking: Asking) => Promise<T>): Promise<T> {
  const client = await askingClient();                     // not part of the key: the answer is the same for all of them
  const minute = Math.floor(Date.now() / KEPT_MS);
  try {
    return await unstable_cache(async () => {
      const answer = await ask({ client });
      if (!isThere(answer)) throw new NotKept(answer);
      return answer;
    }, ["visitor-papers", process.env.VERCEL_DEPLOYMENT_ID ?? "local", JSON.stringify([minute, ...key])], { revalidate: 2 * KEPT_MS / 1000, tags: [PAPERS_TAG] })();
  } catch (error) {
    if (error instanceof NotKept) return error.answer as T;
    throw error;
  }
}

/** One page of the list for whoever looks. */
export async function papersNow(asked: { kind: PaperKind | null; page: number }) {
  const hash = await sessionHash();
  const [member, answer] = await Promise.all([viewer(), read(hash ? webPapers(hash, asked) : forVisitors(["list", asked.kind, asked.page], ({ papers }) => papers.length > 0, (asking) => webPapers(null, asked, asking)))]);
  if (answer.data && !member) answer.data.papers = answer.data.papers.flatMap((paper) => forVisitor(paper) ?? []);
  return { member, answer };
}

/** One paper for whoever looks, or null if there is none for them. The comments are null for a visitor. */
export const paperNow = cache(async (id: number) => {
  const hash = await sessionHash();
  const ask = hash ? webPaper(hash, id) : forVisitors(["paper", id], ({ result }) => result === "ok", (asking) => webPaper(null, id, asking));
  const [member, { data, code }] = await Promise.all([viewer(), read(ask)]);
  if (!data) return { member, code };
  const paper = data.result === "ok" ? (member ? data.paper : forVisitor(data.paper)) : null;
  const { code: unknown } = await asker();
  if (data.result === "ok" && !paper && unknown !== undefined) return { member, code: unknown };   // perhaps a member: not "there is no such paper"
  return { member, found: paper && data.result === "ok" ? { paper, comments: member ? data.comments : null } : null };
});

/** The papers and comments of the member of the session, asked once for a request: the page, the home and the menu share it. */
export const myPapersNow = cache(async () => {
  const hash = await sessionHash();
  return hash && rpc<MyPapers>("web_my_papers", { p_token_hash: byteaHex(hash) });
});

export const papersTakenDown = async (hash: Buffer) => (await webPapers(hash, { kind: null, state: "taken_down" })).papers;

export const paperWrite = (hash: Buffer, name: string, args: Record<string, unknown>): Promise<PaperAnswer> =>
  rpc(name, { p_token_hash: byteaHex(hash), ...args });

/** The last part of a file waits until the database has looked at all of it. */
export const paperPart = (hash: Buffer, args: Record<string, unknown>): Promise<PaperAnswer> =>
  rpc("web_paper_upload_part", { p_token_hash: byteaHex(hash), ...args }, { timeoutMs: 25_000 });

export type FileAnswer = { result: "ok"; name: string; media_type: string; bytes: number; public: boolean } | { result: "not_found" };
export const webFile = (hash: Buffer | null, sha256: string) => rpc<FileAnswer>("web_file", { p_sha256: sha256, p_token_hash: token(hash) });

export const canOperate = (member: SessionMember | null) => Boolean(member && isOwnerOrAbove(member.role));

// ---------------------------------------------------------------- for the pages that are the same for everybody

// Each deployment asks anew: a build finds the answers of the one before it, perhaps with a paper that was taken down since.
// Short: the file of a replaced thumbnail leaves the disk in about a minute.
const publicPapers = unstable_cache(async () => (await webPapers(null, { kind: null }, { client: null })).papers.flatMap((paper) => forVisitor(paper) ?? []),
  ["public-papers", process.env.VERCEL_DEPLOYMENT_ID ?? "local"], { revalidate: 60, tags: [PAPERS_TAG] });

/** The newest public papers, at most 30, or none when the database does not answer or has no papers yet. */
export async function latestPapers(limit: number, locale: Locale = "ko") {
  const { data } = await read(publicPapers());
  return (data ?? []).slice(0, limit).map((paper) => ({
    slug: String(paper.id), title: titleOf(paper, locale) ?? "", kind: paper.kind, date: paper.happened_on ?? "",
    venue: venuesOf(paper, locale)[0] ?? null, thumb: thumbOf(paper),
  }));
}
