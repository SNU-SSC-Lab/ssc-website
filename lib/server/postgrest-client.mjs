// PostgREST HTTP RPC client for the SSC Server Portal (no direct Postgres TCP connection).
// Kept free of `server-only` so `node --test tests/db-postgrest.test.mjs` can exercise the exact
// same signing, header, timeout, and error-mapping code as Next.js server components and actions.

import { SignJWT } from "jose";

const RPC_NAME_RE = /^[a-z][a-z0-9_]*$/;
const HEX_64_RE = /^[0-9a-f]{64}$/i;
const B64URL_RE = /^[A-Za-z0-9_-]{43,}={0,2}$/;
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_KID = "";

export class DbUnavailableError extends Error {
  constructor(message = "Database service is temporarily unavailable", options) {
    super(message, options);
    this.name = "DbUnavailableError";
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
 * Decode SSC_DB_JWT_SECRET into HMAC-SHA256 key bytes:
 * - `b64url:<value>` / `base64url:<value>`: explicit base64url decode
 * - `raw:<value>`: explicit UTF-8 bytes
 * - 64-char hex string (e.g. local `ssc-db` dev/run.sh or migrated plaintext secret): UTF-8 bytes
 * - Unpadded/padded base64url (>= 43 chars, decodes to >= 32 bytes, e.g. `deploy/rotate-jwt.sh`): base64url decode
 * - Otherwise: UTF-8 bytes (must be >= 32 bytes)
 */
export function decodeJwtSecret(secret) {
  const trimmed = String(secret ?? "").trim();
  if (!trimmed) throw new DbUnavailableError("SSC_DB_JWT_SECRET is not set");

  let bytes;
  if (trimmed.startsWith("b64url:") || trimmed.startsWith("base64url:")) {
    const raw = trimmed.slice(trimmed.indexOf(":") + 1);
    bytes = Buffer.from(raw, "base64url");
  } else if (trimmed.startsWith("raw:")) {
    bytes = Buffer.from(trimmed.slice(4), "utf8");
  } else if (HEX_64_RE.test(trimmed)) {
    bytes = Buffer.from(trimmed, "utf8");
  } else if (B64URL_RE.test(trimmed)) {
    const decoded = Buffer.from(trimmed, "base64url");
    bytes = decoded.length >= 32 ? decoded : Buffer.from(trimmed, "utf8");
  } else {
    bytes = Buffer.from(trimmed, "utf8");
  }

  if (bytes.length < 32) {
    throw new DbUnavailableError("SSC_DB_JWT_SECRET must be at least 32 bytes");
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
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new DbUnavailableError("SSC_DB_REST_URL must use http or https");
  }
  const baseUrl = rawUrl.replace(/\/+$/, "");
  const kid = env.SSC_DB_JWT_KID?.trim() || "";
  const siteKey = env.SSC_DB_SITE_KEY?.trim() || "";
  return { baseUrl, secret: rawSecret, kid, siteKey };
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
 * Call one PostgREST RPC (`POST /rpc/<name>`) signed with a short-lived HS256 `ssc_web` JWT.
 * Never logs Authorization headers, JWT secrets, site keys, or session token hashes.
 */
export async function callPostgrestRpc(
  name,
  params = {},
  {
    config = null,
    env = process.env,
    fetchImpl = fetch,
    timeoutMs = DEFAULT_TIMEOUT_MS,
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

  const url = `${resolved.baseUrl}/rpc/${name}`;
  let response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify(params ?? {}),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const errName = err && typeof err === "object" && "name" in err ? String(err.name) : "Error";
    logger.error(`[ssc-db] rpc ${name} network failure (${errName})`);
    throw new DbUnavailableError(`Database RPC ${name} unreachable`, { cause: err });
  }

  if (response.status === 204) {
    return undefined;
  }

  const text = await response.text();
  let parsed = null;
  if (text.trim().length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      if (response.ok) {
        logger.error(`[ssc-db] rpc ${name} invalid JSON (${response.status})`);
        throw new DbUnavailableError(`Database RPC ${name} returned invalid JSON`, { cause: err });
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
  throw new DbUnavailableError(`Database RPC ${name} failed with status ${response.status}`);
}
