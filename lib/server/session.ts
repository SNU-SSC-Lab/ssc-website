import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { SESSION_COOKIE, tokenHash } from "@/lib/auth/oidc.mjs";
import { DbAuthError, DbUnavailableError, isDbConfigured, sessionMember, type SessionMember } from "@/lib/server/db";

/** The session token's hash, or null when the visitor has no session cookie. */
export async function sessionHash(): Promise<Buffer | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? tokenHash(token) : null;
}

/** The signed-in, active member (checked against the database once for every request), or null. */
export const currentMember = cache(async (): Promise<SessionMember | null> => {
  const hash = await sessionHash();
  return hash ? sessionMember(hash) : null;
});

/** For the frame of a page that has something to show without the member: `undefined` when the database did not say who reads. */
export async function memberIfKnown(withinMs?: number): Promise<SessionMember | null | undefined> {
  if (!process.env.GOOGLE_CLIENT_ID || !isDbConfigured()) return null;
  const asked = currentMember().catch((error) => {
    if (error instanceof DbUnavailableError || error instanceof DbAuthError) return undefined;
    throw error;
  });
  return withinMs === undefined ? asked : Promise.race([asked, new Promise<undefined>((resolve) => setTimeout(resolve, withinMs))]);
}

export function sessionCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
