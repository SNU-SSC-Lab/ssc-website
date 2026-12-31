import "server-only";
import { redirect } from "next/navigation";
import { DbAuthError, DbUnavailableError, byteaHex, rpc } from "@/lib/server/db";
import { sessionHash } from "@/lib/server/session";

// The records of the club (ssc-db migration 0006, SPEC-0004). ssc-db decides who sees what: a record that the member
// may not see and one that does not exist are the same answer, and op_* refuses everybody below an owner.

export type RecordLine = {
  id: number;
  kind: string;
  title: string;
  happened_on: string;
  division: string | null;
  files: number;
};

export type Team = { name: string; generation: number | null; ended_on: string | null };

export type RecordsAnswer = {
  result: "ok";
  generation: number | null;
  generations: number[];
  kinds: string[];
  total: number;
  records: RecordLine[];
  copied_at: string | null;
  /** Only an owner gets the teams. */
  teams: Team[] | null;
  /** The kinds that a list without a kind leaves out. An older database does not answer it and leaves nothing out. */
  left_out?: string[];
};

export type RecordFile = {
  name: string;
  caption: string | null;
  problem: "too_big" | "link_only" | "unreadable" | null;
  sha256: string | null;
  bytes: number | null;
  media_type: string | null;
  can_open: boolean;
};

/** A file on the screen, from fileViews() in lib/server/file-link.mjs. */
export type FileView = Pick<RecordFile, "name" | "caption" | "sha256" | "bytes"> & {
  state: "photo" | "open" | "save" | "not_ready" | "no_view" | "no_address" | NonNullable<RecordFile["problem"]>;
  href: string | null;
};

export type ClubRecord = {
  result: "ok";
  id: number;
  kind: string;
  title: string;
  happened_on: string;
  generation: number | null;
  division: string | null;
  fields: Record<string, unknown>;
  body: string;
  files: RecordFile[];
  related: { id: number; title: string }[];
  url: string | null;
  gone: boolean;
  copied_at: string;
};

export type RecordAnswer = ClubRecord | { result: "not_found" };

/** `removed` counts the days that ending a team deleted. */
export type OwnerAnswer = { result: string; removed?: number };

/** Without data, `code` is the error that the database reported, or null when no answer came. dbProblem() says it. */
export type Read<T> = { data: T; code?: undefined } | { data: null; code: string | null };

/** Reads for a page. Without a session, or with one that ran out, the sign-in page comes. */
export async function readAsMember<T>(locale: string, read: (hash: Buffer) => Promise<T>): Promise<Read<T>> {
  const hash = await sessionHash();
  if (!hash) redirect(`/${locale}/server`);
  try {
    return { data: await read(hash) };
  } catch (error) {
    if (error instanceof DbAuthError) redirect(`/${locale}/server`);
    if (error instanceof DbUnavailableError) return { data: null, code: error.code };
    throw error;
  }
}

export async function webRecords(
  hash: Buffer,
  { generation, kind, words, page }: { generation: number | null; kind: string | null; words: string; page: number },
): Promise<RecordsAnswer> {
  return rpc("web_records", {
    p_token_hash: byteaHex(hash), p_generation: generation, p_kind: kind, p_words: words || null, p_page: page,
  });
}

export async function webRecord(hash: Buffer, id: number): Promise<RecordAnswer> {
  return rpc("web_record", { p_token_hash: byteaHex(hash), p_record: id });
}

/** A file, a line, or with neither the whole record. It never comes back. */
export async function opWithdraw(
  hash: Buffer,
  id: number,
  { sha256, line }: { sha256: string | null; line: string | null },
  reason: string,
): Promise<OwnerAnswer> {
  return rpc("op_withdraw", { p_token_hash: byteaHex(hash), p_record: id, p_sha256: sha256, p_line: line, p_reason: reason });
}

/** How many days of the chat opEndTeam would delete with this day. */
export async function opDaysAfter(hash: Buffer, team: string, day: string): Promise<{ result: string; days?: number }> {
  return rpc("op_days_after", { p_token_hash: byteaHex(hash), p_team: team, p_day: day });
}

/** Opens what a team has to every member, or closes it again without a day. */
export async function opEndTeam(hash: Buffer, team: string, endedOn: string | null): Promise<OwnerAnswer> {
  return rpc("op_end_team", { p_token_hash: byteaHex(hash), p_team: team, p_ended_on: endedOn });
}
