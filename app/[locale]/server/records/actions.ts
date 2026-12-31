"use server";

// Server Actions are POST-only and Next checks Origin against Host. Each one passes the session hash to an ssc.op_*
// function, which checks the session and the tier itself; nothing here decides who may do what.

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { safeLocale } from "@/lib/auth/oidc.mjs";
import { bareLine, listHref, readDay, readQuery, readRecordId } from "@/lib/records-model.mjs";
import { DbAuthError } from "@/lib/server/db";
import { opDaysAfter, opEndTeam, opWithdraw, type OwnerAnswer } from "@/lib/server/records-db";
import { sessionHash } from "@/lib/server/session";

export type ActionState = { answer: OwnerAnswer; at: number } | null;

const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");
const answered = (answer: OwnerAnswer): ActionState => ({ answer, at: Date.now() });

async function ask(locale: string, act: (hash: Buffer) => Promise<OwnerAnswer>): Promise<OwnerAnswer> {
  const hash = await sessionHash();
  if (!hash) redirect(`/${locale}/server`);
  try {
    return await act(hash);
  } catch (error) {
    if (error instanceof DbAuthError) redirect(`/${locale}/server`);
    const { code } = error as { code?: string | null };
    console.error("records action failed", code ?? error);
    return { result: code ? "db_error" : "unreachable" };
  }
}

/** What leaves is said in so many words: a line or a file that got lost on the way must not mean the whole record. */
function readTarget(formData: FormData): { sha256: string | null; line: string | null } | null {
  const sha256 = field(formData, "sha256"), line = bareLine(field(formData, "line"));
  switch (field(formData, "what")) {
    case "record": return { sha256: null, line: null };
    case "file": return /^[0-9a-f]{64}$/.test(sha256) ? { sha256, line: null } : null;
    case "line": return /\S/.test(line) ? { sha256: null, line } : null;
    default: return null;
  }
}

export async function withdrawAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const locale = safeLocale(field(formData, "locale"));
  const id = readRecordId(field(formData, "record"));
  const target = readTarget(formData);
  if (!id || !target) return answered({ result: "invalid" });
  const answer = await ask(locale, (hash) => opWithdraw(hash, id, target, field(formData, "reason")));
  const recordIsGone = !target.sha256 && !target.line && (answer.result === "withdrawn" || answer.result === "already");
  if (recordIsGone) {
    const list = listHref(locale, readQuery({ generation: field(formData, "generation") }));
    redirect(`${list}${list.includes("?") ? "&" : "?"}result=${answer.result}`);
  }
  refresh();
  return answered(answer);
}

/** How many days of the chat leave when this day becomes the last one. Null when nobody can tell. */
export async function daysAfterAction(team: string, day: string): Promise<number | null> {
  const lastDay = readDay(String(day)), hash = await sessionHash();
  if (!lastDay || !hash) return null;
  try {
    return (await opDaysAfter(hash, String(team), lastDay)).days ?? null;
  } catch (error) {
    console.error("records count failed", (error as { code?: string }).code ?? error);
    return null;
  }
}

/** Without a day the team is closed again. With one, exactly the days of chat may leave that the owner read about. */
export async function endTeamAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const locale = safeLocale(field(formData, "locale"));
  const team = field(formData, "team");
  const endedOn = readDay(field(formData, "ended_on"));
  if (!team || !(endedOn || field(formData, "what") === "close")) return answered({ result: "invalid" });
  const answer = await ask(locale, async (hash) => {
    if (endedOn && String((await opDaysAfter(hash, team, endedOn)).days) !== field(formData, "days")) return { result: "changed_meanwhile" };
    return opEndTeam(hash, team, endedOn);
  });
  refresh();
  return answered(answer);
}
