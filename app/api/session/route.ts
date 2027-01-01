import { signedAs } from "@/lib/member-nav";
import { DbUnavailableError, isDbConfigured } from "@/lib/server/db";
import { currentMember } from "@/lib/server/session";
import { isLocale } from "@/lib/site-data";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie" };

/** The name and the menus of the member for the menu bar on the pages that are the same for everyone. A visitor without a
 *  session costs no question to the database, and one that does not answer only means that the bar keeps its sign-in button. */
export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams.get("locale") ?? "ko";
  try {
    const member = isDbConfigured() ? await currentMember() : null;
    return Response.json({ signed: signedAs(isLocale(asked) ? asked : "ko", member) ?? null }, { headers });
  } catch (error) {
    if (!(error instanceof DbUnavailableError)) throw error;
    return Response.json({ signed: null }, { headers });
  }
}
