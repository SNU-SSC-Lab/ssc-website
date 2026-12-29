import { visitControl } from "@/lib/server/control-db";

export const dynamic = "force-dynamic";

/** The refresh of the open control screen. For everybody but a superadmin this address does not exist. */
export async function GET() {
  const visit = await visitControl();
  const headers = { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie" };
  if (visit.kind === "hidden") return new Response(null, { status: 404, headers });
  return Response.json(visit, { status: visit.kind === "ok" ? 200 : 503, headers });
}
