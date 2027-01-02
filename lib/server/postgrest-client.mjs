// PostgREST HTTP RPC client for the SSC Server Portal (no direct Postgres TCP connection).
// Kept free of `server-only` so `node --test tests/db-postgrest.test.mjs` can exercise the exact
// same signing, header, timeout, and error-mapping code as Next.js server components and actions.

import { createHmac } from "node:crypto";
import { SignJWT } from "jose";
import { isOwnToken } from "../auth/oidc.mjs";
import { post } from "./entrance.mjs";

const RPC_NAME_RE = /^[a-z][a-z0-9_]*$/;
const STRICT_B64URL_RE = /^[A-Za-z0-9_-]+={0,2}$/;
const LOCAL_HTTP_HOSTS = new Set(["localhost", "127.0.0.1"]);
const DEFAULT_TIMEOUT_MS = 5000;
// The gateway lets 20 questions a second through for the whole site, and 40 more at once. When a room full of members
// opens the site together it answers 429 before the database sees the question, so asking again is safe for writes too.
const DEFAULT_BUSY_MS = 8000;
const DEFAULT_KID = "";

export class DbUnavailableError extends Error {
  /** @param {string | null} code what the database or PostgREST answered, or null when no answer came */
  constructor(message = "Database service is temporarily unavailable", code = null) {
    super(message);
    this.name = "DbUnavailableError";
    this.code = code;
  }
}

export class DbAuthError extends Error {
  constructor(message = "Unauthorized database session or role") {
    super(message);
    this.name = "DbAuthError";
    this.code = "42501";
  }
}

/** Encode a 32-byte session hash (Buffer / Uint8Array) for PostgREST bytea JSON parameters. */
export function byteaHex(hash) {
  return `\\x${Buffer.from(hash).toString("hex")}`;
}

/**
 * Strictly decode SSC_DB_JWT_SECRET as base64url (matching JWK `k` in /etc/ssc-db/jwt.jwks).
 * Never guesses between hex, raw text, and base64url; rejects non-base64url or keys < 32 bytes.
 */
export function decodeJwtSecret(secret) {
  const trimmed = String(secret ?? "").trim();
  if (!trimmed) throw new DbUnavailableError("SSC_DB_JWT_SECRET is not set");
  if (!STRICT_B64URL_RE.test(trimmed) || trimmed.length % 4 === 1) {
    throw new DbUnavailableError("SSC_DB_JWT_SECRET must be a valid base64url string");
  }
  const bytes = Buffer.from(trimmed, "base64url");
  if (bytes.length < 32) {
    throw new DbUnavailableError("SSC_DB_JWT_SECRET must decode to at least 32 bytes");
  }
  const canonical = bytes.toString("base64url");
  if (trimmed.replace(/=+$/, "") !== canonical) {
    throw new DbUnavailableError("SSC_DB_JWT_SECRET must be a valid base64url string");
  }
  return new Uint8Array(bytes);
}

export function isPostgrestConfigured(env = process.env) {
  return Boolean(env.SSC_DB_REST_URL?.trim() && env.SSC_DB_JWT_SECRET?.trim());
}

export function readPostgrestConfig(env = process.env) {
  const rawUrl = env.SSC_DB_REST_URL?.trim();
  const rawSecret = env.SSC_DB_JWT_SECRET?.trim();
  if (!rawUrl || !rawSecret) {
    throw new DbUnavailableError("SSC_DB_REST_URL or SSC_DB_JWT_SECRET is not set");
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new DbUnavailableError("SSC_DB_REST_URL is not a valid URL");
  }
  if (parsed.protocol === "http:") {
    if (!LOCAL_HTTP_HOSTS.has(parsed.hostname)) {
      throw new DbUnavailableError("SSC_DB_REST_URL must use https (http is allowed only for localhost or 127.0.0.1)");
    }
  } else if (parsed.protocol !== "https:") {
    throw new DbUnavailableError("SSC_DB_REST_URL must use https (or http for localhost/127.0.0.1)");
  }
  // Fail fast on malformed secret format before issuing any network request.
  decodeJwtSecret(rawSecret);

  const baseUrl = rawUrl.replace(/\/+$/, "");
  const kid = env.SSC_DB_JWT_KID?.trim() || DEFAULT_KID;
  const siteKey = env.SSC_DB_SITE_KEY?.trim() || "";
  const fallbackAddresses = (env.SSC_DB_FALLBACK_ADDRESSES ?? "").split(",").map((address) => address.trim()).filter(Boolean);
  return { baseUrl, secret: rawSecret, kid, siteKey, fallbackAddresses };
}

export async function signWebJwt({ secret, kid = DEFAULT_KID, role = "ssc_web", ttlSeconds = 60 }) {
  const key = decodeJwtSecret(secret);
  const header = { alg: "HS256", typ: "JWT" };
  if (kid) header.kid = kid;
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ role })
    .setProtectedHeader(header)
    .setIssuedAt(now)
    .setExpirationTime(now + ttlSeconds)
    .sign(key);
}

/**
 * A mark that is the same for every question of one visitor, so that the gateway can give each of them a share of their own.
 * Members often sit behind one address, so a session that this site made has its own mark, and everybody else the one of the
 * address. Whoever has no site key cannot tell from a mark whose it is. Null without a key or an address: the gateway then counts as before.
 * @param {{ token?: string, addresses?: string | null }} visitor addresses: x-vercel-forwarded-for, which Vercel writes and a visitor cannot
 * @param {string | undefined} key
 */
export function clientMark({ token, addresses }, key) {
  if (!key) return null;
  const address = addresses?.split(",")[0].trim();
  const who = isOwnToken(token, key) ? `session ${token}` : address && `address ${address}`;
  return who ? createHmac("sha256", key).update(`client ${who}`).digest("hex").slice(0, 32) : null;
}

/**
 * Call one PostgREST RPC (`POST /rpc/<name>`) signed with a short-lived HS256 `ssc_web` JWT.
 * Never logs Authorization headers, JWT secrets, site keys, or session token hashes. Its errors have no `cause`,
 * because that can hold a part of the answer, and callers log errors whole.
 */
export async function callPostgrestRpc(
  name,
  params = {},
  {
    config = null,
    client = /** @type {string | null} */ (null),
    env = process.env,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    busyMs = DEFAULT_BUSY_MS,
    logger = console,
  } = {},
) {
  if (typeof name !== "string" || !RPC_NAME_RE.test(name)) {
    throw new Error(`Invalid RPC name: ${String(name)}`);
  }

  const resolved = config ?? readPostgrestConfig(env);
  const jwt = await signWebJwt({ secret: resolved.secret, kid: resolved.kid });
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: `Bearer ${jwt}`,
  };
  if (resolved.siteKey) {
    headers["X-SSC-Site-Key"] = resolved.siteKey;
  }
  if (client) headers["X-SSC-Client"] = client;

  const url = `${resolved.baseUrl}/rpc/${name}`;
  const giveUpAt = Date.now() + busyMs;
  let response;
  try {
    for (;;) {
      response = await post(url, {
        headers,
        body: JSON.stringify(params ?? {}),
        timeoutMs,
        fallbackAddresses: resolved.fallbackAddresses ?? [],
      });
      const pause = 200 + Math.random() * 600;                          // apart, so that the refused do not come back together
      if (response.status !== 429 || Date.now() + pause > giveUpAt) break;
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  } catch (err) {
    logger.error(`[ssc-db] rpc ${name} network failure (${typeof err.code === "string" ? err.code : err.name})`);
    throw new DbUnavailableError(`Database RPC ${name} unreachable`);
  }

  if (response.status === 204) {
    return undefined;
  }

  let parsed = null;
  if (response.text.trim().length > 0) {
    try {
      parsed = JSON.parse(response.text);
    } catch {
      if (response.ok) {
        logger.error(`[ssc-db] rpc ${name} invalid JSON (${response.status})`);
        throw new DbUnavailableError(`Database RPC ${name} returned invalid JSON`);
      }
    }
  }

  if (response.ok) {
    return parsed;
  }

  const pgCode = parsed && typeof parsed === "object" && typeof parsed.code === "string" ? parsed.code : null;
  if (pgCode === "42501") {
    throw new DbAuthError(typeof parsed.message === "string" ? parsed.message : "Permission denied");
  }

  logger.error(`[ssc-db] rpc ${name} failed (status=${response.status}${pgCode ? ` code=${pgCode}` : ""})`);
  // 503 and 504 carry a code too, but PostgREST says with them that the database behind it did not answer.
  const answered = response.status !== 503 && response.status !== 504;
  // A 404 without a code comes from the nginx in front, which does not let this function through yet.
  const code = pgCode ?? (response.status === 404 ? "404" : null);
  throw new DbUnavailableError(`Database RPC ${name} failed with status ${response.status}`, answered ? code : null);
}
