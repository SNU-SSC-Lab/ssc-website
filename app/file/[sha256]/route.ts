import { Readable } from "node:stream";
import { isSha256 } from "@/lib/papers-model.mjs";
import { DbUnavailableError } from "@/lib/server/db";
import { get } from "@/lib/server/entrance.mjs";
import { LIFETIME_S, readFilesConfig, signedFileUrl } from "@/lib/server/file-link.mjs";
import { webFile } from "@/lib/server/papers-db";
import { readPostgrestConfig } from "@/lib/server/postgrest-client.mjs";
import { sessionHash } from "@/lib/server/session";

export const dynamic = "force-dynamic";
// the whole picture, at most 5 MiB, also over a slow phone: it is read from the files server as fast as the browser takes it
const PICTURE_MS = 110_000;
export const maxDuration = 120;

const PRIVATE = "private, no-store";
// ssc-db cannot call back what a cache holds, so SPEC-0007 gives a public file one hour and no more.
const PUBLIC = "public, max-age=3600, s-maxage=3600";
const nothing = (status: number) => new Response(null, { status, headers: { "Cache-Control": PRIVATE } });

/** The entrances of the database lead to its files too, so they stand in for a dead address of the same host. */
function fallbackAddresses(url: string) {
  const { baseUrl, fallbackAddresses: addresses } = readPostgrestConfig();
  return new URL(baseUrl).host === new URL(url).host ? addresses : [];
}

/**
 * A file of a paper or a picture of the site, at an address that stays the same. ssc-db says who may have it. A picture goes
 * through here, so that a page that is made once for everybody can show it. A PDF is larger than what is worth carrying: the
 * browser gets it from the files server, at an address that is signed for an hour and so never cached.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ sha256: string }> }) {
  const { sha256 } = await params;
  if (!isSha256(sha256)) return nothing(404);
  try {
    const file = await webFile(await sessionHash(), sha256);
    if (file.result !== "ok") return nothing(404);
    const config = readFilesConfig();
    if (!config) return nothing(503);
    const url = signedFileUrl(config, { ...file, sha256 }, Math.floor(Date.now() / 1000) + LIFETIME_S);
    if (file.media_type !== "image/webp") return new Response(null, { status: 307, headers: { Location: url, "Cache-Control": PRIVATE } });
    const picture = await get(url, { headers: {}, timeoutMs: PICTURE_MS, fallbackAddresses: fallbackAddresses(url) }).catch(() => null);
    if (picture?.statusCode !== 200) {
      picture?.destroy();
      return nothing(503);
    }
    return new Response(Readable.toWeb(picture) as ReadableStream, {
      headers: { "Content-Type": "image/webp", "Content-Length": String(file.bytes), "Cache-Control": file.public ? PUBLIC : PRIVATE },
    });
  } catch (error) {
    if (error instanceof DbUnavailableError) return nothing(503);
    throw error;
  }
}
