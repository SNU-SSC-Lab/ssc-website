// Dead, false and slow entrances of the database, played by local servers on addresses of 127.0.0.0/8:
//   node --test tests/db-entrance.test.mjs
// Needs `openssl` for the throwaway certificates, and a system that listens on all of 127.0.0.0/8 (Linux, Windows).

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import dns from "node:dns/promises";
import { once } from "node:events";
import https from "node:https";
import net from "node:net";
import { after, afterEach, before, beforeEach, describe, mock, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import tls from "node:tls";
import { inspect } from "node:util";
import { DbUnavailableError, callPostgrestRpc } from "../lib/server/postgrest-client.mjs";

const SITE_KEY = randomBytes(32).toString("hex");
const SECRET = randomBytes(32).toString("base64url");
const SESSION = `\\x${randomBytes(32).toString("hex")}`;

function certificate(name, type = "DNS") {
  const pem = execFileSync("openssl", [
    "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2",
    "-subj", `/CN=${name}`, "-addext", `subjectAltName=${type}:${name}`, "-keyout", "-", "-out", "-",
  ], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  return { key: pem, cert: pem.match(/-----BEGIN CERTIFICATE-----[^]+?-----END CERTIFICATE-----/)[0] };
}

function hasOpenssl() {
  try {
    return Boolean(execFileSync("openssl", ["version"], { stdio: ["ignore", "pipe", "ignore"] }));
  } catch {
    return false;
  }
}

describe("entrances of the database", { skip: !hasOpenssl() && "openssl not found" }, () => {
  const servers = [];
  let good, otherName, untrusted, port, resolved;
  let host, hosts = 0;
  let lastAddress = 1;

  /** Every entrance gets an address of its own, because the client remembers the dead ones. */
  const newAddress = () => `127.0.7.${++lastAddress}`;

  async function listen(server) {
    const address = newAddress();
    const entrance = { address, connections: 0, requests: [], bytes: 0, server };
    server.on("connection", (socket) => {
      entrance.connections += 1;
      socket.on("error", () => {});
    });
    server.listen(port, address);
    await once(server, "listening");
    port = server.address().port;
    servers.push(server);
    return entrance;
  }

  const accepting = (onSocket = (socket) => socket.resume()) => listen(net.createServer(onSocket));

  async function speaking(pair, answer) {
    const server = https.createServer(pair);
    const entrance = await listen(server);
    server.on("secureConnection", (socket) => socket.on("data", (chunk) => { entrance.bytes += chunk.length; }));
    server.on("tlsClientError", () => {});
    server.on("request", async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      entrance.requests.push({ url: req.url, headers: req.headers, body });
      answer(req, res);
    });
    return entrance;
  }

  const booked = (req, res) => res.writeHead(200, { "Content-Type": "application/json", Connection: "close" }).end('{"result":"booked"}');
  const bookedAndKept = (req, res) => res.writeHead(200, { "Content-Type": "application/json" }).end('{"result":"booked"}');

  async function reserve(entrances, { fallback = [], ...options } = {}) {
    resolved = entrances.map(({ address }) => address);
    const started = performance.now();
    const said = [];
    const outcome = await callPostgrestRpc("web_reserve", { p_token_hash: SESSION, p_machine: "pc" }, {
      config: {
        baseUrl: `https://${host}:${port}`, secret: SECRET, kid: "k1", siteKey: SITE_KEY,
        fallbackAddresses: fallback.map(({ address }) => address),
      },
      logger: { error: (...args) => said.push(args) },
      ...options,
    }).then((answer) => ({ answer }), (error) => ({ error }));
    return { ...outcome, said, ms: Math.round(performance.now() - started) };
  }

  before(() => {
    [good, otherName, untrusted] = ["*.example.test", "*.other.test", "*.example.test"].map((name) => certificate(name));
    tls.setDefaultCACertificates([good.cert, otherName.cert]);
    mock.method(dns, "lookup", async (name) => {
      assert.equal(name, host);
      return resolved.map((address) => ({ address, family: 4 }));
    });
  });

  beforeEach(() => { host = `db${++hosts}.example.test`; }); // so no test gets a kept connection of another

  afterEach(() => {
    for (const server of servers) server.closeAllConnections?.();
  });

  after(() => {
    mock.restoreAll();
    for (const server of servers) server.close();
  });

  test("the answer comes through the address that lives, and the next request skips the dead ones", async (t) => {
    const silent = await accepting();
    const refusing = { address: newAddress() };
    const live = await speaking(good, booked);
    const entrances = [silent, refusing, live];

    const gaveUp = once(silent.server, "connection").then(([socket]) => once(socket, "close"));
    const first = await reserve(entrances);
    assert.deepEqual(first.answer, { result: "booked" });
    assert.ok(first.ms < 2000, `${first.ms} ms, so it waited for the whole limit of a dead address`);
    assert.equal(live.requests.length, 1);
    assert.equal(live.requests[0].url, "/rpc/web_reserve");
    assert.equal(live.requests[0].headers.host, `${host}:${port}`);
    assert.equal(live.requests[0].headers["x-ssc-site-key"], SITE_KEY);
    assert.deepEqual(JSON.parse(live.requests[0].body), { p_token_hash: SESSION, p_machine: "pc" });

    await gaveUp;
    const second = await reserve(entrances);
    assert.deepEqual(second.answer, { result: "booked" });
    assert.equal(silent.connections, 1, "the dead address was called again");
    assert.equal(live.requests.length, 2);
    assert.ok(second.ms < first.ms, `${second.ms} ms after ${first.ms} ms`);
    t.diagnostic(`dead addresses first: ${first.ms} ms, next request: ${second.ms} ms`);
  });

  test("an address that fails at once costs no waiting", async () => {
    // Waiting for the four would cost 1200 ms every time, a busy computer costs time only now and then.
    const times = [];
    for (let round = 0; round < 3; round++) {
      const closing = [];
      for (let i = 0; i < 4; i++) closing.push(await accepting((socket) => socket.destroy()));
      const { answer, ms } = await reserve([...closing, await speaking(good, booked)]);
      assert.deepEqual(answer, { result: "booked" });
      times.push(ms);
    }
    assert.ok(Math.min(...times) < 900, `${times} ms`);
  });

  test("a live connection is used again", async () => {
    const live = await speaking(good, bookedAndKept);
    for (let i = 0; i < 3; i++) {
      assert.deepEqual((await reserve([live], { timeoutMs: 300 })).answer, { result: "booked" });
      await sleep(400); // the limit of an answered request must not close the connection
    }
    assert.equal(live.requests.length, 3);
    assert.equal(live.connections, 1);
  });

  test("a connection that a frozen function kept too long is not used again", async () => {
    const live = await speaking(good, bookedAndKept);
    await reserve([live]);
    const now = Date.now;
    mock.method(Date, "now", () => now() + 5000);
    const { answer } = await reserve([live]);
    Date.now.mock.restore();
    assert.deepEqual(answer, { result: "booked" });
    assert.equal(live.connections, 2);
  });

  test("a write whose answer is lost is sent exactly once", async () => {
    for (const lose of [(req) => req.socket.destroy(), () => {}]) {
      const losing = await speaking(good, lose);
      const other = await speaking(good, booked);
      const { error } = await reserve([losing, other], { timeoutMs: 1500 });
      assert.ok(error instanceof DbUnavailableError);
      await sleep(500);
      assert.equal(losing.requests.length + other.requests.length, 1);
    }
  });

  test("a kept connection that breaks under a write does not send it again", async () => {
    let calls = 0;
    const live = await speaking(good, (req, res) => (++calls === 1 ? bookedAndKept(req, res) : req.socket.destroy()));
    const other = await speaking(good, booked);
    assert.deepEqual((await reserve([live, other])).answer, { result: "booked" });
    const { error } = await reserve([live, other]);
    assert.ok(error instanceof DbUnavailableError);
    await sleep(500);
    assert.equal(live.connections, 1);
    assert.equal(live.requests.length + other.requests.length, 2);
  });

  test("a wrong certificate is refused and nothing is sent to it", async () => {
    for (const pair of [otherName, untrusted]) {
      const wrong = await speaking(pair, booked);
      const { error } = await reserve([wrong]);
      assert.ok(error instanceof DbUnavailableError);

      const wrongToo = await speaking(pair, booked);
      const live = await speaking(good, booked);
      assert.deepEqual((await reserve([wrongToo, live])).answer, { result: "booked" });
      for (const { connections, requests, bytes } of [wrong, wrongToo]) {
        assert.deepEqual({ connections, requests, bytes }, { connections: 1, requests: [], bytes: 0 });
      }
    }
  });

  test("when all are dead the usual error comes within the limit of 5 seconds", async (t) => {
    const dead = [await accepting(), await accepting(), { address: newAddress() }, await accepting()];
    const { error, ms } = await reserve(dead);
    assert.ok(error instanceof DbUnavailableError);
    assert.equal(error.message, "Database RPC web_reserve unreachable");
    assert.ok(ms < 5500, `${ms} ms`);
    t.diagnostic(`all dead: ${ms} ms`);
  });

  test("after an outage of all, the dead ones are tried again", async () => {
    let alive = false;
    const inside = await speaking(good, booked);
    const back = await accepting((socket) => {
      if (!alive) return socket.destroy();
      const to = net.connect(port, inside.address);
      socket.pipe(to).pipe(socket);
      to.on("error", () => {});
    });
    assert.ok((await reserve([back])).error instanceof DbUnavailableError);
    alive = true;
    assert.deepEqual((await reserve([back])).answer, { result: "booked" });
  });

  test("the limit holds while connecting, and nothing is sent after it", async () => {
    const inside = await speaking(good, booked);
    const slow = await accepting(async (socket) => {
      await sleep(900);
      const to = net.connect(port, inside.address);
      socket.pipe(to).pipe(socket);
      to.on("error", () => {});
    });
    const { error, ms } = await reserve([slow], { timeoutMs: 400 });
    assert.ok(error instanceof DbUnavailableError);
    assert.ok(ms < 800, `${ms} ms`);
    await sleep(1200);
    assert.equal(inside.requests.length, 0);
  });

  test("a fallback address is called only after every resolved one failed", async () => {
    const [silent, live, fallback] = [await accepting(), await speaking(good, booked), await speaking(good, booked)];
    assert.deepEqual((await reserve([silent, live], { fallback: [fallback] })).answer, { result: "booked" });
    assert.equal(fallback.connections, 0);

    const dead = [await accepting(), await accepting()];
    assert.deepEqual((await reserve(dead, { fallback: [fallback] })).answer, { result: "booked" });
    assert.equal(fallback.requests.length, 1);
  });

  test("each address is tried once even when DNS and fallback overlap", async () => {
    const dead = await accepting((socket) => socket.destroy());
    const live = await speaking(good, booked);
    const { answer } = await reserve([dead, dead], { fallback: [dead, dead, live] });
    assert.deepEqual(answer, { result: "booked" });
    assert.equal(live.requests.length, 1);
    assert.equal(dead.connections, 1);
    // The next request goes straight to the last round for this address.
    assert.ok((await reserve([dead], { fallback: [dead] })).error instanceof DbUnavailableError);
    assert.equal(dead.connections, 2);
  });

  test("a timeout closes a pending handshake promptly", async () => {
    let closed = false;
    const silent = await accepting((socket) => socket.on("close", () => { closed = true; }).resume());
    const { error } = await reserve([silent], { timeoutMs: 300 });
    assert.ok(error instanceof DbUnavailableError);
    assert.equal(silent.connections, 1);
    await sleep(150);
    assert.ok(closed);
  });

  test("a slow query does not demote a healthy address", async () => {
    const first = await speaking(good, (req, res) => {
      if (first.requests.length > 1) booked(req, res);
    });
    const second = await speaking(good, booked);
    await reserve([first], { timeoutMs: 400 });
    assert.deepEqual((await reserve([first, second])).answer, { result: "booked" });
    assert.equal(first.requests.length, 2);
  });

  test("an IP URL checks the original IP even on a fallback connection", async () => {
    host = newAddress();
    const pair = certificate(`127.0.7.${lastAddress + 1}`, "IP");
    const fallback = await speaking(pair, booked);
    tls.setDefaultCACertificates([pair.cert]);
    try {
      const { error } = await reserve([{ address: host }], { fallback: [fallback] });
      assert.ok(error instanceof DbUnavailableError);
      assert.equal(fallback.requests.length, 0);
    } finally {
      tls.setDefaultCACertificates([good.cert, otherName.cert]);
    }
  });

  test("the secrets are in no error and no log", async () => {
    const printed = ["log", "info", "warn", "error", "debug"].map((name) => mock.method(console, name, () => {}));
    const failing = [
      { address: newAddress() },
      await speaking(untrusted, booked),
      await speaking(good, (req) => req.socket.destroy()),
      await speaking(good, () => {}),
    ];
    const outcomes = [];
    for (const entrance of failing) outcomes.push(await reserve([entrance], { timeoutMs: 1000, logger: console }));
    const text = inspect([outcomes, printed.map((method) => method.mock.calls.map((call) => call.arguments))], { depth: 20, showHidden: true });
    printed.forEach((method) => method.mock.restore());
    assert.equal(outcomes.filter(({ error }) => error instanceof DbUnavailableError).length, failing.length);
    for (const secret of [SITE_KEY, SECRET, SESSION.slice(2), "Bearer"]) assert.equal(text.includes(secret), false);
  });
});
