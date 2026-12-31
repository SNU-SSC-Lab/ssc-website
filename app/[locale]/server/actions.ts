"use server";

// Server Actions are POST-only and Next checks Origin against Host, so they are the CSRF-safe way to change
// state here. Each action re-checks the session and tier rules in PostgreSQL (ssc._change_members).

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, safeLocale } from "@/lib/auth/oidc.mjs";
import { isServerAccount } from "@/lib/member-roles.mjs";
import { DbAuthError, DbUnavailableError, isOwnerOrAbove, isRole, logout, updateMember } from "@/lib/server/db";
import { currentMember, sessionCookieOptions, sessionHash } from "@/lib/server/session";

export async function signOut(formData: FormData) {
  const locale = safeLocale(String(formData.get("locale") ?? ""));
  const hash = await sessionHash();
  if (hash) {
    try {
      await logout(hash);
    } catch (error) {
      if (!(error instanceof DbUnavailableError)) throw error;
    }
  }
  (await cookies()).set(SESSION_COOKIE, "", sessionCookieOptions(0));
  redirect(`/${locale}/server`);
}

export async function saveMember(formData: FormData) {
  const locale = safeLocale(String(formData.get("locale") ?? ""));
  const hash = await sessionHash();
  if (!hash) redirect(`/${locale}/server`);
  const memberId = String(formData.get("member_id") ?? "");
  const rawRole = String(formData.get("role") ?? "");
  const account = String(formData.get("linux_account") ?? "").trim().toLowerCase();
  const division = String(formData.get("division") ?? "").trim();
  const generationRaw = String(formData.get("generation") ?? "").trim();
  const active = formData.get("active") === "on";

  let generation: number | null = null;
  let result: string;
  if (!/^\d+$/.test(memberId) || !isRole(rawRole)) {
    result = "invalid";
  } else if (account && !isServerAccount(account)) {
    result = "invalid_account";
  } else if (division.length > 50) {
    result = "invalid_division";
  } else if (generationRaw && !/^[1-9]\d?$/.test(generationRaw)) {
    result = "invalid_generation";
  } else {
    generation = generationRaw ? Number(generationRaw) : null;
    try {
      result = await updateMember(hash, memberId, rawRole, account, active, division, generation);
    } catch (error) {
      if (error instanceof DbAuthError || (error as { code?: string }).code === "42501") {
        let stillOwner = false;
        try {
          const me = await currentMember();
          stillOwner = Boolean(me && isOwnerOrAbove(me.role));
        } catch {
          stillOwner = false;
        }
        if (!stillOwner) redirect(`/${locale}/server`);
        result = "forbidden";
      } else if (error instanceof DbUnavailableError) {
        result = error.code ? "db_error" : "unavailable";
      } else {
        throw error;
      }
    }
  }
  redirect(`/${locale}/server/admin?result=${encodeURIComponent(result)}&member=${encodeURIComponent(memberId)}`);
}
