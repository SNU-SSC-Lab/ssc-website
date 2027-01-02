import "server-only";
import { cookies, headers } from "next/headers";
import { SESSION_COOKIE } from "@/lib/auth/oidc.mjs";
import {
  ROLES,
  assignableRoles,
  canEditMember,
  isOwnerOrAbove,
  isRole,
  type Role,
} from "@/lib/member-roles.mjs";
import {
  DbAuthError,
  DbUnavailableError,
  byteaHex,
  callPostgrestRpc,
  clientMark,
  isPostgrestConfigured,
} from "@/lib/server/postgrest-client.mjs";

// The website talks to ssc-db through PostgREST HTTP RPCs signed with a short-lived HS256 JWT
// carrying role `ssc_web`. No Postgres TCP connection or database password is used here.

export {
  DbAuthError,
  DbUnavailableError,
  ROLES,
  assignableRoles,
  byteaHex,
  canEditMember,
  isOwnerOrAbove,
  isRole,
  type Role,
};

export function isDbConfigured(): boolean {
  return isPostgrestConfigured(process.env);
}

/**
 * Shared PostgREST RPC caller for server modules (including lib/server/reserve-db.ts).
 * Sends `POST /rpc/<name>` with a 60s HS256 `ssc_web` JWT and optional `X-SSC-Site-Key`.
 * Raises `DbAuthError` (`code === "42501"`) on expired session / insufficient tier errors and
 * `DbUnavailableError` on network, timeout, 401/404/429, or 5xx backend failures.
 *
 * `client` says for whom the site asks. An answer that is kept for everybody cannot read the request, so it passes null, or
 * the mark that was read outside.
 */
export async function rpc<T = unknown>(
  name: string, args: Record<string, unknown> = {}, { client, timeoutMs }: { client?: string | null; timeoutMs?: number } = {},
): Promise<T> {
  return (await callPostgrestRpc(name, args, { client: client === undefined ? await askingClient() : client, timeoutMs })) as T;
}

/** The mark of whoever asks for the page. */
export const askingClient = async () => clientMark({
  token: (await cookies()).get(SESSION_COOKIE)?.value, addresses: (await headers()).get("x-vercel-forwarded-for"),
}, process.env.SSC_DB_SITE_KEY?.trim());

export type SessionMember = {
  member_id: string;
  display_name: string;
  email: string;
  role: Role;
  linux_account: string | null;
  /** An older database does not answer these two for the session. */
  division?: string | null;
  generation?: number | null;
};

export type MemberRow = SessionMember & {
  slack_user_id: string;
  division: string | null;
  generation: number | null;
  active: boolean;
  google_linked: boolean;
  updated_at: Date;
  updated_by: string;
};

type RawSessionRow = {
  member_id: string | number;
  display_name: string;
  email: string;
  role: Role;
  linux_account: string | null;
  division?: string | null;
  generation?: number | null;
};

type RawMemberRow = RawSessionRow & {
  slack_user_id: string;
  active: boolean;
  google_linked: boolean;
  updated_at: string;
  updated_by: string;
};

function toSessionMember(row: RawSessionRow) {
  return {
    member_id: String(row.member_id),
    display_name: row.display_name,
    email: row.email,
    role: row.role,
    linux_account: row.linux_account ?? null,
    division: row.division ?? null,
    generation: row.generation === null || row.generation === undefined ? null : Number(row.generation),
  };
}

function toMemberRow(row: RawMemberRow): MemberRow {
  return {
    ...toSessionMember(row),
    slack_user_id: row.slack_user_id,
    active: Boolean(row.active),
    google_linked: Boolean(row.google_linked),
    updated_at: new Date(row.updated_at),
    updated_by: row.updated_by,
  };
}

export async function login(email: string, sub: string, hash: Buffer, ttlSeconds: number): Promise<string> {
  const result = await rpc<string>("web_login", {
    p_email: email,
    p_google_sub: sub,
    p_token_hash: byteaHex(hash),
    p_ttl: `${ttlSeconds} seconds`,
  });
  return String(result);
}

export async function sessionMember(hash: Buffer): Promise<SessionMember | null> {
  const rows = await rpc<RawSessionRow[]>("web_session", {
    p_token_hash: byteaHex(hash),
  });
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return toSessionMember(rows[0]);
}

export async function logout(hash: Buffer): Promise<void> {
  await rpc<void>("web_logout", {
    p_token_hash: byteaHex(hash),
  });
}

export async function listMembers(hash: Buffer): Promise<MemberRow[]> {
  const rows = await rpc<RawMemberRow[]>("op_members", {
    p_token_hash: byteaHex(hash),
  });
  if (!Array.isArray(rows)) return [];
  return rows.map(toMemberRow);
}

export async function updateMember(
  hash: Buffer,
  memberId: string,
  role: Role,
  linuxAccount: string,
  active: boolean,
  division: string,
  generation: number | null,
): Promise<string> {
  const result = await rpc<string>("op_update_member", {
    p_token_hash: byteaHex(hash),
    p_member_id: Number(memberId),
    p_role: role,
    p_linux_account: linuxAccount || null,
    p_active: active,
    p_division: division || null,
    p_generation: generation,
  });
  return String(result);
}
