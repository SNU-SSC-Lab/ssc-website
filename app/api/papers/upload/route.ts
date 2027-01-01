import { Readable } from "node:stream";
import type { ReadableStream as NodeStream } from "node:stream/web";
import { PART_BYTES, readPartAddress } from "@/lib/papers-model.mjs";
import { DbAuthError, DbUnavailableError } from "@/lib/server/db";
import { paperPart, type PaperAnswer } from "@/lib/server/papers-db";
import { sessionHash } from "@/lib/server/session";

export const dynamic = "force-dynamic";
export const maxDuration = 30; // the last part waits for the database, which gets 25 s

const answer = (status: number, body: PaperAnswer) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store, max-age=0" } });

/** Next checks Origin only for Server Actions, and a page of another site must not send files with a member's cookie. */
function isFromThisSite(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return Boolean(origin && host && URL.canParse(origin) && new URL(origin).host === host);
}

/** The body, or null as soon as it is longer than a part may be, whatever its header says. */
async function readPart(body: Request["body"]): Promise<Buffer | null> {
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  if (body) for await (const chunk of Readable.fromWeb(body as NodeStream<Uint8Array>)) {
    bytes += chunk.length;
    if (bytes > PART_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** One part of a file: POST /api/papers/upload?paper=1&slot=pdf&sha256=…&part=1 with the bytes as the body. */
export async function POST(request: Request) {
  if (!isFromThisSite(request)) return answer(403, { result: "invalid" });
  const hash = await sessionHash();
  if (!hash) return answer(401, { result: "signed_out" });
  const address = readPartAddress(new URL(request.url).searchParams);
  if (!address) return answer(400, { result: "invalid" });
  const part = await readPart(request.body);
  if (!part) return answer(413, { result: "too_large", limit: PART_BYTES });
  try {
    return answer(200, await paperPart(hash, { ...address, p_content: part.toString("base64") }));
  } catch (error) {
    if (error instanceof DbAuthError) return answer(401, { result: "signed_out" });
    if (error instanceof DbUnavailableError) return answer(503, { result: error.code ? "db_error" : "unreachable" });
    throw error;
  }
}
