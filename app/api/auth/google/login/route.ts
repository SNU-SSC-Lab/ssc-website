import { NextResponse, type NextRequest } from "next/server";
import { FLOW_COOKIE, FLOW_TTL_SECONDS, encodeFlow, portalPath, startFlow } from "@/lib/auth/oidc.mjs";
import { isDbConfigured } from "@/lib/server/db";
import { sessionCookieOptions } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Starts Google sign-in: keeps state, nonce and the PKCE verifier in a short-lived httpOnly cookie. Where sign-in is
 *  not set up, the member page says so (the landing's button is on every copy of the site). */
export function GET(request: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const locale = request.nextUrl.searchParams.get("locale");
  if (!clientId || !isDbConfigured()) return NextResponse.redirect(new URL(portalPath(locale, null), request.nextUrl.origin));
  const redirectUri = new URL("/api/auth/google/callback", request.nextUrl.origin).toString();
  const { flow, url } = startFlow({ clientId, redirectUri, locale });
  const response = NextResponse.redirect(url);
  response.cookies.set(FLOW_COOKIE, encodeFlow(flow), { ...sessionCookieOptions(FLOW_TTL_SECONDS), path: "/api/auth/google" });
  return response;
}
