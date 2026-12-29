import { DbAuthError } from "@/lib/server/db";
import { equipmentLocker } from "@/lib/server/equipment-db";
import { sessionHash } from "@/lib/server/session";

export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  Pragma: "no-cache",
  Vary: "Cookie",
};
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const hash = await sessionHash();
  if (!hash)
    return Response.json({ result: "unauthorized" }, { status: 401, headers });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id))
    return Response.json({ result: "hidden" }, { status: 404, headers });
  try {
    const locker = await equipmentLocker(hash, id);
    return Response.json(
      locker ? { result: "ok", locker } : { result: "hidden" },
      { status: locker ? 200 : 404, headers },
    );
  } catch (error) {
    return Response.json(
      { result: error instanceof DbAuthError ? "unauthorized" : "unreachable" },
      { status: error instanceof DbAuthError ? 401 : 503, headers },
    );
  }
}
