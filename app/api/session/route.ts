import { DbUnavailableError, isDbConfigured } from "@/lib/server/db";
import { currentMember } from "@/lib/server/session";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie" };

/** Whose name the menu bar shows on the pages that are the same for everyone. A visitor without a session costs no
 *  question to the database, and a database that does not answer only means that the bar keeps its sign-in button. */
export async function GET() {
  try {
    const member = isDbConfigured() ? await currentMember() : null;
    return Response.json({ name: member?.display_name ?? null }, { headers });
  } catch (error) {
    if (!(error instanceof DbUnavailableError)) throw error;
    return Response.json({ name: null }, { headers });
  }
}
