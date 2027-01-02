import { createRemoteJWKSet, jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";
import {
  FLOW_COOKIE, GOOGLE, SESSION_COOKIE, SESSION_TTL_SECONDS, checkClaims, decodeFlow, portalPath, sessionToken, tokenHash,
} from "@/lib/auth/oidc.mjs";
import { DbAuthError, DbUnavailableError, isDbConfigured, login } from "@/lib/server/db";
import { sessionCookieOptions } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const jwks = createRemoteJWKSet(new URL(GOOGLE.jwks));
const GOOGLE_LIMIT_MS = 5000;

/** Google's name for an error, like "invalid_client". Any other text could hold a code or an address, so it is not logged. */
const errorName = (value: unknown) => (typeof value === "string" && /^[a-z_]{1,40}$/.test(value) ? value : "no known error name");
/** Why no answer came or why it does not count, like "ECONNREFUSED" or "ERR_JWT_EXPIRED". Never the message: it can quote the answer. */
const reasonOf = (error: unknown) => {
  const { name, code, cause } = error as { name?: string; code?: unknown; cause?: { code?: unknown } };
  return [code, cause?.code].find((value) => typeof value === "string") ?? name;
};

/**
 * Google redirects here with ?code&state. Checks the flow cookie, exchanges the code (PKCE), verifies the ID
 * token, then asks the database whether this Google account belongs to an active member (ssc.web_login).
 * Unknown or inactive accounts get no session. No Google tokens are stored. What goes wrong with Google or the database
 * leaves one line in the log: the step and the kind of failure, never a token or an email.
 */
export async function GET(request: NextRequest) {
  const flow = decodeFlow(request.cookies.get(FLOW_COOKIE)?.value);
  const params = request.nextUrl.searchParams;
  const done = (error: string | null) => {
    const response = NextResponse.redirect(new URL(portalPath(flow?.locale, error), request.nextUrl.origin));
    response.cookies.set(FLOW_COOKIE, "", { ...sessionCookieOptions(0), path: "/api/auth/google" });
    return response;
  };
  const failed = (step: string, why: unknown, shown = "failed") => {
    console.error(`[google-login] failed at ${step}: ${why}`);
    return done(shown);
  };

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret || !isDbConfigured()) return new NextResponse("Sign-in is not configured", { status: 503 });
  if (!flow || !params.get("state") || params.get("state") !== flow.state) return done("expired");
  const refusal = params.get("error");
  if (refusal) return refusal === "access_denied" ? done("cancelled") : failed("answer", errorName(refusal));
  const code = params.get("code");
  if (!code) return done("expired");

  let status: number;
  let answer: { id_token?: unknown; error?: unknown } | null;
  try {
    const exchange = await fetch(GOOGLE.token, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: new URL("/api/auth/google/callback", request.nextUrl.origin).toString(),
        grant_type: "authorization_code",
        code_verifier: flow.verifier,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(GOOGLE_LIMIT_MS),
    });
    status = exchange.status;
    answer = await exchange.json().catch(() => null);
  } catch (error) {
    return failed("token", reasonOf(error));
  }
  const idToken = answer?.id_token;
  if (typeof idToken !== "string") return failed("token", `${status} ${errorName(answer?.error)}`);

  let claims;
  try {
    ({ payload: claims } = await jwtVerify(idToken, jwks, { issuer: GOOGLE.issuers, audience: clientId }));
  } catch (error) {
    return failed("id_token", reasonOf(error));
  }
  const identity = checkClaims(claims, { clientId, nonce: flow.nonce });
  if ("error" in identity) return failed("claims", identity.error, identity.error);

  const token = sessionToken(process.env.SSC_DB_SITE_KEY?.trim());
  let result: string;
  try {
    result = await login(identity.email, identity.sub, tokenHash(token), SESSION_TTL_SECONDS);
  } catch (error) {
    if (error instanceof DbAuthError || (error instanceof DbUnavailableError && error.code)) return failed("member", error.code, "db_error");
    if (error instanceof DbUnavailableError) return done("unavailable");
    throw error;
  }
  if (result !== "ok") return done(result);
  const response = done(null);
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(SESSION_TTL_SECONDS));
  return response;
}
