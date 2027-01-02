// Unit, fault-injection, and live ssc-db PostgREST integration tests for lib/server/postgrest-client.mjs.
//
// Always runs unit + mock HTTP server tests without Docker:
//   node --test tests/db-postgrest.test.mjs
//
// Also runs live integration tests against a real ssc-db stack when run via ssc-db's dev/run.sh
// (or when SSC_DB_REST_URL + SSC_DB_JWT_SECRET are set):
//   bash /path/to/ssc-db/dev/run.sh node --test /path/to/ssc_website/tests/db-postgrest.test.mjs

import assert from "node:assert/strict";
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import http from "node:http";
import { inspect } from "node:util";
import net from "node:net";
import { after, before, describe, test } from "node:test";
import { decodeProtectedHeader, jwtVerify } from "jose";
import { sessionToken, tokenHash } from "../lib/auth/oidc.mjs";
import {
  DbAuthError,
  DbUnavailableError,
  byteaHex,
  callPostgrestRpc,
  clientMark,
  decodeJwtSecret,
  isPostgrestConfigured,
  readPostgrestConfig,
  signWebJwt,
} from "../lib/server/postgrest-client.mjs";

describe("PostgREST JWT secret decoding, URL policy, and signing", () => {
  test("accepts valid base64url keys (>= 32 bytes) and rejects non-base64url or short keys without guessing", () => {
    const raw32 = randomBytes(32);
    const b64url = raw32.toString("base64url");
    assert.equal(b64url.length, 43);
    assert.deepEqual(Buffer.from(decodeJwtSecret(b64url)), raw32);
    // Padded base64url of the same 32 bytes is also valid base64url.
    assert.deepEqual(Buffer.from(decodeJwtSecret(`${b64url}=`)), raw32);

    // 86-char base64url of a 64-byte migrated plaintext secret decodes back to the exact 64 UTF-8 bytes.
    const raw64 = Buffer.from(randomBytes(32).toString("hex"), "utf8");
    const migratedK = raw64.toString("base64url");
    assert.equal(migratedK.length, 86);
    assert.deepEqual(Buffer.from(decodeJwtSecret(migratedK)), raw64);

    for (const bad of [
      "",
      "too-short",
      randomBytes(31).toString("base64url"),
      `b64url:${b64url}`,
      `raw:${b64url}`,
      "not+standard/base64+with+plus+and+slashes+0000000000",
      "contains spaces and is long enough to be over forty three chars",
      `${b64url}AA`, // 45 chars (length % 4 === 1 is invalid base64url)
      `${"A".repeat(42)}B`, // non-canonical trailing padding bits
    ]) {
      assert.throws(() => decodeJwtSecret(bad), DbUnavailableError, `expected reject for ${bad}`);
    }
  });

  test("allows https anywhere and restricts http strictly to localhost and 127.0.0.1", () => {
    const validKey = randomBytes(32).toString("base64url");
    for (const url of [
      "https://db.example.invalid/",
      "http://localhost:3000",
      "http://127.0.0.1:8080/",
    ]) {
      const cfg = readPostgrestConfig({ SSC_DB_REST_URL: url, SSC_DB_JWT_SECRET: validKey });
      assert.equal(cfg.baseUrl, url.replace(/\/+$/, ""));
    }

    for (const badUrl of [
      "http://db.example.invalid",
      "http://10.0.0.5:8080",
      "http://localhost.evil.invalid:8080",
      "http://[::1]:3000",
      "ftp://localhost:3000",
      "not-a-url",
    ]) {
      assert.throws(
        () => readPostgrestConfig({ SSC_DB_REST_URL: badUrl, SSC_DB_JWT_SECRET: validKey }),
        DbUnavailableError,
        `expected URL rejection for ${badUrl}`,
      );
    }
  });

  test("reads the fallback addresses of the entrance, and has none by default", () => {
    const env = { SSC_DB_REST_URL: "https://db.example.invalid", SSC_DB_JWT_SECRET: randomBytes(32).toString("base64url") };
    assert.deepEqual(readPostgrestConfig(env).fallbackAddresses, []);
    assert.deepEqual(readPostgrestConfig({ ...env, SSC_DB_FALLBACK_ADDRESSES: " " }).fallbackAddresses, []);
    assert.deepEqual(readPostgrestConfig({ ...env, SSC_DB_FALLBACK_ADDRESSES: "192.0.2.1, 192.0.2.2," }).fallbackAddresses, ["192.0.2.1", "192.0.2.2"]);
  });

  test("signs a 60s HS256 ssc_web JWT carrying kid and verifies cleanly", async () => {
    const secret = randomBytes(32).toString("base64url");
    const jwt = await signWebJwt({ secret, kid: "k2" });
    const header = decodeProtectedHeader(jwt);
    assert.equal(header.alg, "HS256");
    assert.equal(header.kid, "k2");

    const { payload } = await jwtVerify(jwt, decodeJwtSecret(secret), { algorithms: ["HS256"] });
    assert.equal(payload.role, "ssc_web");
    assert.equal((payload.exp ?? 0) - (payload.iat ?? 0), 60);
  });

  test("isPostgrestConfigured checks both URL and JWT secret", () => {
    assert.equal(isPostgrestConfigured({}), false);
    assert.equal(isPostgrestConfigured({ SSC_DB_REST_URL: "http://127.0.0.1:8080" }), false);
    assert.equal(
      isPostgrestConfigured({
        SSC_DB_REST_URL: "http://127.0.0.1:8080",
        SSC_DB_JWT_SECRET: randomBytes(32).toString("base64url"),
      }),
      true,
    );
  });
});

describe("PostgREST HTTP client fault handling and header discipline", () => {
  const secret = randomBytes(32).toString("base64url");
  const siteKey = "a".repeat(64);
  let server;
  let baseUrl;
  let lastRequest = null;
  let busyAnswers = 0;                                                     // how many more times busy_then_ok says 429
  let failures = 0;

  before(async () => {
    server = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      lastRequest = {
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      };

      if (req.url === "/rpc/web_logout") {
        res.writeHead(204);
        res.end();
        return;
      }
      if (req.url === "/rpc/op_members") {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ code: "42501", message: "operator only" }));
        return;
      }
      if (req.url === "/rpc/web_machines") {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ code: "42501", message: "session required" }));
        return;
      }
      if (req.url === "/rpc/web_reserve") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ result: "booked" }));
        return;
      }
      if (req.url === "/rpc/busy_then_ok") {
        const isBusy = busyAnswers > 0;
        if (isBusy) busyAnswers--;
        res.writeHead(isBusy ? 429 : 200, { "Content-Type": "application/json" });
        res.end(isBusy ? "" : JSON.stringify({ result: "ok" }));
        return;
      }
      if (req.url === "/rpc/fail_502") {
        failures++;
        res.writeHead(502, { "Content-Type": "text/plain" });
        res.end("Bad Gateway");
        return;
      }
      if (req.url === "/rpc/fail_401") {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ message: "JWT expired" }));
        return;
      }
      if (req.url === "/rpc/fail_429") {
        res.writeHead(429, { "Content-Type": "text/plain" });
        res.end("Too Many Requests");
        return;
      }
      if (req.url === "/rpc/stalled_body" || req.url === "/rpc/cut_body") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.write("[");
        if (req.url === "/rpc/cut_body") setTimeout(() => res.destroy(), 20);
        return;
      }
      if (req.url === "/rpc/not_json") {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end("MADE-UP-PRIVATE-PAGE");
        return;
      }
      if (req.url === "/rpc/moved") {
        res.writeHead(307, { Location: "/rpc/elsewhere" });
        res.end();
        return;
      }
      if (req.url === "/rpc/slow_rpc") {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify("late"));
          }
        }, 400);
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  test("gives a session of this site a mark of its own, everybody else the one of the address, and tells neither", async () => {
    const addresses = "203.0.113.7, 10.0.0.1", mark = (token, where = addresses, key = siteKey) => clientMark({ token, addresses: where }, key);
    const token = sessionToken(siteKey), visitor = mark(undefined);
    assert.match(visitor, /^[0-9a-f]{32}$/);
    assert.equal(visitor, mark(undefined, "203.0.113.7"));
    assert.notEqual(visitor, mark(undefined, "203.0.113.8"));
    assert.notEqual(visitor, mark(undefined, addresses, "b".repeat(64)));
    assert.match(mark(token), /^[0-9a-f]{32}$/);
    assert.equal(mark(token), mark(token, "203.0.113.8"), "the same member from another address");
    assert.equal(new Set([visitor, mark(token), mark(sessionToken(siteKey))]).size, 3, "two members behind one address");
    const [random, seal] = token.split(".");
    for (const invented of ["x", random, `${random}.`, `.${seal}`, `${random}x.${seal}`, `${random}.${seal}x`, `${token}.x`, sessionToken("b".repeat(64)), sessionToken(undefined)])
      assert.equal(mark(invented), visitor, `an invented cookie counts as its address: ${invented.length}`);
    for (const nothing of [mark(undefined, null), mark(undefined, ""), mark(token, addresses, "")]) assert.equal(nothing, null);
    const config = { baseUrl, secret, kid: "k1", siteKey };
    await callPostgrestRpc("web_session", {}, { config, client: visitor });
    assert.equal(lastRequest.headers["x-ssc-client"], visitor);
    await callPostgrestRpc("web_session", {}, { config });
    assert.equal(lastRequest.headers["x-ssc-client"], undefined);
  });

  test("sends Bearer JWT and X-SSC-Site-Key when configured, omits site key when empty, and handles 204", async () => {
    const out = await callPostgrestRpc(
      "web_logout",
      { p_token_hash: byteaHex(tokenHash("tok-1")) },
      { config: { baseUrl, secret, kid: "k2", siteKey } },
    );
    assert.equal(out, undefined);
    assert.equal(lastRequest.method, "POST");
    assert.equal(lastRequest.url, "/rpc/web_logout");
    assert.equal(lastRequest.headers["x-ssc-site-key"], siteKey);
    const bearer = String(lastRequest.headers.authorization || "").replace(/^Bearer /, "");
    assert.equal(decodeProtectedHeader(bearer).kid, "k2");
    await jwtVerify(bearer, decodeJwtSecret(secret), { algorithms: ["HS256"] });

    await callPostgrestRpc(
      "web_session",
      { p_token_hash: byteaHex(tokenHash("tok-2")) },
      { config: { baseUrl, secret, kid: "k1", siteKey: "" } },
    );
    assert.equal(lastRequest.headers["x-ssc-site-key"], undefined);
  });

  test("maps PostgREST 42501 on op_members and expired-session web_machines to DbAuthError with .code === '42501'", async () => {
    await assert.rejects(
      callPostgrestRpc("op_members", {}, { config: { baseUrl, secret, kid: "k1", siteKey } }),
      (err) => err instanceof DbAuthError && err.code === "42501",
    );
    await assert.rejects(
      callPostgrestRpc(
        "web_machines",
        {
          p_token_hash: byteaHex(tokenHash("expired-session")),
          p_from: "2026-12-28T00:00:00.000Z",
          p_to: "2026-12-29T00:00:00.000Z",
        },
        { config: { baseUrl, secret, kid: "k1", siteKey } },
      ),
      (err) => err instanceof DbAuthError && err.code === "42501",
    );
  });

  test("sends named JSON parameters for web_reserve with p_token_hash hex and p_amounts object (not string)", async () => {
    const hash = tokenHash("reserve-session");
    const res = await callPostgrestRpc(
      "web_reserve",
      {
        p_token_hash: byteaHex(hash),
        p_id: "6f1c0a52-5a0e-4a3e-9f0e-0c4a5d1b7a11",
        p_machine: "pc",
        p_starts_at: "2026-12-28T05:00:00.000Z",
        p_ends_at: "2026-12-28T07:00:00.000Z",
        p_amounts: { swb: 1, ram_gib: 16 },
      },
      { config: { baseUrl, secret, kid: "k1", siteKey } },
    );
    assert.deepEqual(res, { result: "booked" });
    const sent = JSON.parse(lastRequest.body);
    assert.equal(sent.p_token_hash, byteaHex(hash));
    assert.equal(typeof sent.p_amounts, "object");
    assert.deepEqual(sent.p_amounts, { swb: 1, ram_gib: 16 });
  });

  test("asks again while the gateway is busy, and not after any other refusal", async () => {
    const config = { baseUrl, secret, kid: "k1", siteKey }, logger = { error: () => {} };
    busyAnswers = 2;
    assert.deepEqual(await callPostgrestRpc("busy_then_ok", { p: 1 }, { config, logger }), { result: "ok" });
    assert.equal(busyAnswers, 0);
    busyAnswers = 1000;
    await assert.rejects(callPostgrestRpc("busy_then_ok", {}, { config, logger, busyMs: 900 }), DbUnavailableError);
    assert.ok(busyAnswers < 1000 && busyAnswers >= 994, `asked ${1000 - busyAnswers} times`);
    failures = 0;
    await assert.rejects(callPostgrestRpc("fail_502", {}, { config, logger }), DbUnavailableError);
    assert.equal(failures, 1);
  });

  test("maps 502, 401, 429, timeout, and connection refused to DbUnavailableError without logging secrets", async () => {
    const logs = [];
    const logger = { error: (...args) => logs.push(args.join(" ")) };
    const sentHash = byteaHex(tokenHash("secret-session-token"));

    for (const fn of ["fail_502", "fail_401", "fail_429"]) {
      await assert.rejects(
        callPostgrestRpc(fn, { p_token_hash: sentHash }, { config: { baseUrl, secret, kid: "k1", siteKey }, busyMs: 0, logger }),
        DbUnavailableError,
      );
    }
    await assert.rejects(
      callPostgrestRpc("slow_rpc", {}, { config: { baseUrl, secret, kid: "k1", siteKey }, timeoutMs: 80, logger }),
      DbUnavailableError,
    );
    await assert.rejects(
      callPostgrestRpc(
        "web_session",
        { p_token_hash: sentHash },
        { config: { baseUrl: "http://127.0.0.1:1", secret, kid: "k1", siteKey }, timeoutMs: 500, logger },
      ),
      DbUnavailableError,
    );

    const combinedLogs = logs.join("\n");
    assert.ok(logs.length >= 5);
    assert.equal(combinedLogs.includes(secret), false, "JWT secret leaked to error log");
    assert.equal(combinedLogs.includes(siteKey), false, "site key leaked to error log");
    assert.equal(combinedLogs.includes(sentHash), false, "session token hash leaked to error log");
    assert.equal(combinedLogs.includes("Bearer "), false, "Bearer token leaked to error log");
  });

  test("an answer that stops halfway is DbUnavailableError too", async () => {
    for (const fn of ["stalled_body", "cut_body"]) {
      await assert.rejects(
        callPostgrestRpc(fn, {}, { config: { baseUrl, secret, kid: "k1", siteKey }, timeoutMs: 200, logger: { error() {} } }),
        DbUnavailableError,
      );
    }
  });

  test("an error carries nothing of what came, because callers log it whole", async () => {
    const error = await callPostgrestRpc("not_json", {}, { config: { baseUrl, secret, kid: "k1", siteKey }, logger: { error() {} } })
      .catch((e) => e);
    assert.ok(error instanceof DbUnavailableError);
    assert.equal(inspect(error).includes("MADE-UP-PRIVATE-PAGE"), false);
  });

  test("a redirect is refused, because the site key and the session would follow it", async () => {
    await assert.rejects(
      callPostgrestRpc("moved", {}, { config: { baseUrl, secret, kid: "k1", siteKey }, logger: { error() {} } }),
      DbUnavailableError,
    );
    assert.equal(lastRequest.url, "/rpc/moved");
  });

  test("rejects malformed RPC names before making any HTTP call", async () => {
    await assert.rejects(
      callPostgrestRpc("../members", {}, { config: { baseUrl, secret, kid: "k1", siteKey } }),
      /Invalid RPC name/,
    );
  });
});

// Minimal zero-dependency PostgreSQL simple-query runner (SCRAM-SHA-256 / cleartext) used ONLY by this
// test to promote one synthetic test operator when dev/run.sh provides SSC_DB_TEST_URL.
async function runOwnerSql(pgUrl, sqlText) {
  const u = new URL(pgUrl);
  const user = decodeURIComponent(u.username || "postgres");
  const password = decodeURIComponent(u.password || "");
  const database = decodeURIComponent(u.pathname.replace(/^\//, "") || "postgres");
  const host = u.hostname || "127.0.0.1";
  const port = Number(u.port || 5432);

  const frame = (type, payload) => {
    const out = Buffer.allocUnsafe(5 + payload.length);
    out[0] = type.charCodeAt(0);
    out.writeInt32BE(4 + payload.length, 1);
    payload.copy(out, 5);
    return out;
  };
  const hmac = (key, data) => createHmac("sha256", key).update(data).digest();
  const sha256 = (data) => createHash("sha256").update(data).digest();
  const xorBuf = (a, b) => Buffer.from(a.map((v, i) => v ^ b[i]));

  await new Promise((resolve, reject) => {
    const sock = net.createConnection({ host, port });
    let buf = Buffer.alloc(0);
    let clientNonce = "";
    let clientFirstBare = "";
    let querySent = false;

    const cleanup = (err) => {
      sock.destroy();
      if (err) reject(err);
      else resolve();
    };
    sock.setTimeout(5000, () => cleanup(new Error("Postgres test helper timed out")));
    sock.on("error", cleanup);
    sock.on("connect", () => {
      const body = Buffer.from(`\x00\x03\x00\x00user\0${user}\0database\0${database}\0\0`, "utf8");
      const startup = Buffer.allocUnsafe(4 + body.length);
      startup.writeInt32BE(4 + body.length, 0);
      body.copy(startup, 4);
      sock.write(startup);
    });
    sock.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 5) {
        const type = String.fromCharCode(buf[0]);
        const len = buf.readInt32BE(1);
        if (buf.length < 1 + len) break;
        const msg = buf.subarray(5, 1 + len);
        buf = buf.subarray(1 + len);

        if (type === "E") {
          return cleanup(new Error(`Postgres error: ${msg.toString("utf8")}`));
        }
        if (type === "R") {
          const auth = msg.readInt32BE(0);
          if (auth === 3) {
            sock.write(frame("p", Buffer.from(`${password}\0`, "utf8")));
          } else if (auth === 10) {
            clientNonce = randomBytes(18).toString("base64");
            clientFirstBare = `n=,r=${clientNonce}`;
            const firstMsg = Buffer.from(`n,,${clientFirstBare}`, "utf8");
            const mech = Buffer.from("SCRAM-SHA-256\0", "utf8");
            const payload = Buffer.allocUnsafe(mech.length + 4 + firstMsg.length);
            mech.copy(payload, 0);
            payload.writeInt32BE(firstMsg.length, mech.length);
            firstMsg.copy(payload, mech.length + 4);
            sock.write(frame("p", payload));
          } else if (auth === 11) {
            const serverFirst = msg.subarray(4).toString("utf8");
            const fields = Object.fromEntries(serverFirst.split(",").map((kv) => [kv[0], kv.slice(2)]));
            const salt = Buffer.from(fields.s, "base64");
            const iter = Number(fields.i);
            const salted = pbkdf2Sync(password, salt, iter, 32, "sha256");
            const clientKey = hmac(salted, "Client Key");
            const storedKey = sha256(clientKey);
            const withoutProof = `c=biws,r=${fields.r}`;
            const authMsg = `${clientFirstBare},${serverFirst},${withoutProof}`;
            const proof = xorBuf(clientKey, hmac(storedKey, authMsg)).toString("base64");
            sock.write(frame("p", Buffer.from(`${withoutProof},p=${proof}`, "utf8")));
          }
        } else if (type === "Z") {
          if (!querySent) {
            querySent = true;
            sock.write(frame("Q", Buffer.from(`${sqlText}\0`, "utf8")));
          } else {
            sock.write(frame("X", Buffer.alloc(0)));
            return cleanup(null);
          }
        }
      }
    });
  });
}

// Live integration test against a real ssc-db stack (dev/run.sh exports SSC_DB_TEST_REST & plain SSC_DB_TEST_JWT_SECRET).
const liveUrl = (process.env.SSC_DB_REST_URL || process.env.SSC_DB_TEST_REST || "").trim().replace(/\/+$/, "");
const rawTestSecret = (process.env.SSC_DB_TEST_JWT_SECRET || "").trim();
const liveSecret =
  (process.env.SSC_DB_JWT_SECRET || "").trim() ||
  (rawTestSecret ? Buffer.from(rawTestSecret, "utf8").toString("base64url") : "");
const liveOwnerUrl = (process.env.SSC_DB_TEST_URL || "").trim();
const liveSkip = (!liveUrl || !liveSecret) && "SSC_DB_REST_URL/SSC_DB_TEST_REST not set";

describe("live ssc-db PostgREST contract", { skip: liveSkip }, () => {
  const siteKey = (process.env.SSC_DB_SITE_KEY || "").trim();
  const kid = (process.env.SSC_DB_JWT_KID || "").trim();
  const config = { baseUrl: liveUrl, secret: liveSecret, kid, siteKey };

  async function callAsRole(role, fn, params) {
    const jwt = await signWebJwt({ secret: liveSecret, kid, role });
    const res = await fetch(`${liveUrl}/rpc/${fn}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${jwt}`,
      },
      body: JSON.stringify(params),
      cache: "no-store",
    });
    if (res.status === 204) return undefined;
    const body = await res.json();
    assert.equal(res.ok, true, `${role} ${fn} failed (${res.status}): ${JSON.stringify(body)}`);
    return body;
  }

  test("web_login -> web_session -> web_logout (204) -> op_members/op_update_member -> kid switch -> web_machines", async () => {
    const suffix = randomBytes(4).toString("hex").toUpperCase();
    const memberSid = `U0W${suffix}`;
    const memberEmail = `web.${suffix.toLowerCase()}@example.com`;
    const tok = `tok-${suffix}`;
    const hashHex = byteaHex(tokenHash(tok));
    const actorSid = `U0A${suffix}`;
    if (liveOwnerUrl) await runOwnerSql(liveOwnerUrl,
      `insert into ssc.members (slack_user_id, email, display_name, role, active, updated_by)
       values ('${actorSid}', 'actor.${suffix.toLowerCase()}@example.com', 'Synthetic Organizer', 'owner', true, 'test')`);

    // Seed synthetic member through ssc_ax (dev/run.sh authenticator allows ssc_ax for tests).
    const reg = await callAsRole("ssc_ax", "ax_register_member", {
      p_slack_user_id: memberSid,
      p_email: memberEmail,
      p_display_name: "Web Integration User",
      p_actor: actorSid,
    });
    assert.equal(reg, "created");

    // 1. web_login -> web_session -> non-operator op_members 42501.
    const loginRes = await callPostgrestRpc(
      "web_login",
      {
        p_email: memberEmail,
        p_google_sub: `sub-${suffix}`,
        p_token_hash: hashHex,
        p_ttl: "1 day",
      },
      { config },
    );
    assert.equal(loginRes, "ok");

    const sess = await callPostgrestRpc("web_session", { p_token_hash: hashHex }, { config });
    assert.equal(Array.isArray(sess), true);
    assert.equal(sess.length, 1);
    assert.equal(sess[0].email, memberEmail);
    assert.equal(sess[0].role, "member");

    await assert.rejects(
      callPostgrestRpc("op_members", { p_token_hash: hashHex }, { config }),
      (err) => err instanceof DbAuthError && err.code === "42501",
    );

    // 2. Promote the synthetic member to superadmin and verify the five-field contract.
    if (liveOwnerUrl) {
      await runOwnerSql(
        liveOwnerUrl,
        `update ssc.members set role = 'superadmin', updated_by = 'test' where slack_user_id = '${memberSid}'`,
      );
      const rows = await callPostgrestRpc("op_members", { p_token_hash: hashHex }, { config });
      assert.equal(Array.isArray(rows), true);
      const me = rows.find((r) => r.slack_user_id === memberSid);
      assert.ok(me, "promoted operator missing from op_members");

      const upd = await callPostgrestRpc(
        "op_update_member",
        {
          p_token_hash: hashHex,
          p_member_id: me.member_id,
          p_role: "superadmin",
          p_linux_account: "ssc07",
          p_active: true,
          p_division: "Digital",
          p_generation: 12,
        },
        { config },
      );
      assert.equal(upd, "updated");

      const unch = await callPostgrestRpc(
        "op_update_member",
        {
          p_token_hash: hashHex,
          p_member_id: me.member_id,
          p_role: "superadmin",
          p_linux_account: "ssc07",
          p_active: true,
          p_division: "Digital",
          p_generation: 12,
        },
        { config },
      );
      assert.equal(unch, "unchanged");
      const saved = (await callPostgrestRpc("op_members", { p_token_hash: hashHex }, { config }))
        .find((r) => r.member_id === me.member_id);
      assert.equal(saved.division, "Digital");
      assert.equal(saved.generation, 12);
      assert.equal(await callPostgrestRpc("op_update_member", {
        p_token_hash: hashHex, p_member_id: me.member_id, p_role: "superadmin",
        p_linux_account: "ssc07", p_active: true, p_division: null, p_generation: null,
      }, { config }), "updated");
      const cleared = (await callPostgrestRpc("op_members", { p_token_hash: hashHex }, { config }))
        .find((r) => r.member_id === me.member_id);
      assert.equal(cleared.division, null);
      assert.equal(cleared.generation, null);

      const lastOp = await callPostgrestRpc(
        "op_update_member",
        {
          p_token_hash: hashHex,
          p_member_id: me.member_id,
          p_role: "member",
          p_linux_account: "ssc07",
          p_active: true,
          p_division: null,
          p_generation: null,
        },
        { config },
      );
      assert.equal(lastOp, "last_operator");
    }

    // 3. Also verify 0003 reservation RPC works through the same shared RPC client.
    const now = new Date();
    const later = new Date(now.getTime() + 3600_000);
    const machines = await callPostgrestRpc(
      "web_machines",
      { p_token_hash: hashHex, p_from: now.toISOString(), p_to: later.toISOString() },
      { config },
    );
    assert.equal(machines.result, "ok");

    // 4. Signing with an explicit kid header sets the protected header cleanly (used against JWKS PostgREST).
    const jwtWithK2 = await signWebJwt({ secret: liveSecret, kid: "k2" });
    assert.equal(decodeProtectedHeader(jwtWithK2).kid, "k2");
    await jwtVerify(jwtWithK2, decodeJwtSecret(liveSecret), { algorithms: ["HS256"] });

    // 5. web_logout returns 204 (undefined), clears the session, and expired/logged-out web_machines raises 42501.
    const logoutOut = await callPostgrestRpc("web_logout", { p_token_hash: hashHex }, { config });
    assert.equal(logoutOut, undefined);

    const afterLogout = await callPostgrestRpc("web_session", { p_token_hash: hashHex }, { config });
    assert.deepEqual(afterLogout, []);

    await assert.rejects(
      callPostgrestRpc(
        "web_machines",
        { p_token_hash: hashHex, p_from: now.toISOString(), p_to: later.toISOString() },
        { config },
      ),
      (err) => err instanceof DbAuthError && err.code === "42501",
    );
  });
});
