// The built site, with a database and a Google that the test plays. Needs `npm run build` first.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import http from "node:http";
import { text } from "node:stream/consumers";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { SignJWT, exportJWK, generateKeyPair } from "jose";

const root = fileURLToPath(new URL("../../", import.meta.url));
export const notBuilt = existsSync(new URL("../../.next/BUILD_ID", import.meta.url)) ? false : "the site is not built";

export const CLIENT_ID = "made-up-client";
export const member = { member_id: 7, display_name: "홍길동", email: "hong@example.test", role: "member", linux_account: "ssc07" };

/** What PostgREST answers for a function that the database does not have. */
export const unknownFunction = [404, { code: "PGRST202", message: "no such function" }];
/** The connection ends without an answer. */
export const silent = "silent";

/**
 * `db` holds the answer of each function of the database: a value, [status, value], `silent`, or a function of the
 * parameters that gives one of them. `google` holds the answers of its two addresses in the same way. With `withFiles` the
 * site also has a files server, which gives what `files` holds by the hash.
 */
export async function startPortal({ port = 0, withFiles = false } = {}) {
  const keys = await generateKeyPair("RS256");
  const portal = {
    db: {}, google: {}, files: {}, called: [], log: "",
    /** An ID token as Google signs it. */
    idToken: (claims, key = keys.privateKey) => new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "g1" })
      .setIssuedAt().setExpirationTime("5m").setIssuer("https://accounts.google.com").setAudience(CLIENT_ID).sign(key),
  };
  const jwks = { keys: [{ ...(await exportJWK(keys.publicKey)), kid: "g1", alg: "RS256", use: "sig" }] };

  const answers = http.createServer(async (request, response) => {
    const sha256 = /^\/files\/([0-9a-f]{64})\?/.exec(request.url)?.[1];
    if (sha256) {
      portal.called.push({ kind: "file", name: request.url });
      const bytes = portal.files[sha256];
      return response.writeHead(bytes ? 200 : 404, { "Content-Type": "image/webp" }).end(bytes);
    }
    const body = await text(request);
    const [, kind, name] = /^\/(rpc|google)\/(.+)$/.exec(request.url.replace(/^\/(token|oauth2)/, "/google/$1")) ?? [];
    portal.called.push({ kind, name, body, client: request.headers["x-ssc-client"] });
    let answer = kind === "rpc" ? portal.db[name] ?? unknownFunction : name === "token" ? portal.google.token : portal.google.keys ?? jwks;
    if (typeof answer === "function") answer = await answer(kind === "rpc" ? JSON.parse(body) : new URLSearchParams(body));
    if (answer === silent) return request.socket.destroy();
    const [status, value] = Array.isArray(answer) && Number.isInteger(answer[0]) ? answer : [200, answer];
    response.writeHead(status, { "Content-Type": "application/json" }).end(typeof value === "string" && kind === "google" ? value : JSON.stringify(value));
  }).listen(0, "127.0.0.1");
  await once(answers, "listening");
  const source = `http://127.0.0.1:${answers.address().port}`;

  if (!port) {
    const probe = http.createServer().listen(0, "127.0.0.1");
    await once(probe, "listening");
    port = probe.address().port;
    probe.close();
  }
  portal.url = `http://localhost:${port}`;
  const site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: root, stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env, NEXT_TELEMETRY_DISABLED: "1", SSC_TEST_GOOGLE: source,
      VERCEL_DEPLOYMENT_ID: `test-${Date.now()}`,                            // or what the run before kept would answer
      NODE_OPTIONS: `--import ${new URL("./fake-google.mjs", import.meta.url).href}`,
      GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: "made-up-secret",
      SSC_DB_REST_URL: source, SSC_DB_JWT_SECRET: randomBytes(32).toString("base64url"),
      SSC_DB_SITE_KEY: "a".repeat(64), SSC_DB_FALLBACK_ADDRESSES: "", SSC_DB_FILES_URL: withFiles ? source : "", SSC_DB_FILES_KEY: withFiles ? randomBytes(32).toString("hex") : "",
    },
  });
  for (const stream of [site.stdout, site.stderr]) stream.on("data", (chunk) => { portal.log += chunk; });

  portal.stop = async () => {
    answers.close();
    answers.closeAllConnections();
    if (site.exitCode === null) { site.kill(); await once(site, "exit"); }
  };
  /** One request as a visitor. `signedIn` sends a session, and `db.web_session` says whose it is. */
  portal.get = async (path, { signedIn = false, cookie = "", address = "" } = {}) => {
    const response = await fetch(new URL(path, portal.url), {
      redirect: "manual", headers: { cookie: [signedIn && "ssc_session=made-up-session", cookie].filter(Boolean).join("; "), ...(address && { "x-vercel-forwarded-for": address }) },
    });
    const html = await response.text();
    // a sheet whose question is answered later comes behind the page, and a script puts it in its place
    const main = [/<main[^]*<\/main>/.exec(html)?.[0], ...html.match(/<div hidden id="S:[^]*?(?=<script)/g) ?? []].join("");
    return { status: response.status, location: response.headers.get("location"), headers: response.headers, html, main };
  };

  for (let tries = 0; ; tries++) {
    if (site.exitCode !== null || tries === 300) { await portal.stop(); throw new Error(`the site did not start\n${portal.log}`); }
    if (await fetch(`${portal.url}/robots.txt`).then((r) => r.ok, () => false)) return portal;
    await sleep(100);
  }
}
