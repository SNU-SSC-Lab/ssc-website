// The way to the database. The name of its public entrance stands for several addresses, and some can be dead.
// So a connection is made ready first (TCP, TLS, certificate), on whichever address answers. Only then is the
// request written on it, once. From there on nothing is tried again, because a reservation must not run twice.

import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { text } from "node:stream/consumers";
import { setTimeout as sleep } from "node:timers/promises";
import tls from "node:tls";

// Measured from outside the campus on 2026-12-29: 51 whole requests on new connections took 0.76 to 2.01 s.
const READY_LIMIT_MS = 2000;
// The next address starts beside a late one. One after the other, four silent ones would use up the 5 s of a page.
const HEAD_START_MS = 300;
const DEAD_MS = 60_000;
// As long as `fetch` keeps an idle connection. A longer one is more often dead when the next request is written.
const IDLE_MS = 4000;

const deadUntil = new Map();
const isDead = (address) => deadUntil.get(address) > Date.now();

/** A connection to one address, with its certificate checked for the name of the entrance. */
function ready(address, { host, port, servername, entrance: { signal } }) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host: address, port, servername, ALPNProtocols: ["http/1.1"], rejectUnauthorized: true,
      // IP URLs have no SNI. Check the URL host even when a fallback answered.
      checkServerIdentity: (_, cert) => tls.checkServerIdentity(host, cert),
    });
    socket.setNoDelay(true); // or the request waits until the end of the handshake is acknowledged
    const limit = setTimeout(() => socket.destroy(new Error("not ready in time")), READY_LIMIT_MS);
    const abort = () => socket.destroy(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    function cleanup() {
      clearTimeout(limit);
      signal.removeEventListener("abort", abort);
      socket.off("error", failed);
    }
    function failed(err) {
      cleanup();
      if (!signal.aborted) deadUntil.set(address, Date.now() + DEAD_MS);
      reject(err);
    }
    socket.once("error", failed);
    socket.once("secureConnect", () => {
      cleanup();
      deadUntil.delete(address);
      resolve(socket);
    });
  });
}

/** The first of these addresses that is ready, or null. The next one starts when all before it failed, or are late. */
async function firstReady(addresses, options) {
  const tries = [];
  let winner = null;
  for (const address of addresses) {
    if (winner || options.entrance.signal.aborted) break;
    tries.push(ready(address, options));
    const delay = sleep(HEAD_START_MS, null, { signal: options.entrance.signal });
    winner = await Promise.race([Promise.any(tries), delay]).catch(() => null);
  }
  winner ||= await Promise.any(tries).catch(() => null);
  for (const late of tries) late.then((socket) => socket !== winner && socket.destroy(), () => {});
  return winner;
}

async function connect(options) {
  const { fallbackAddresses } = options.entrance;
  const resolved = await dns.lookup(options.host, { all: true }).then((all) => all.map(({ address }) => address), () => []);
  const primary = new Set(resolved);
  const preferred = [], fallback = [], deferred = [];
  for (const address of new Set([...primary, ...fallbackAddresses])) {
    if (isDead(address)) deferred.push(address);
    else if (primary.has(address)) preferred.push(address);
    else fallback.push(address);
  }
  for (const addresses of [preferred, fallback, deferred]) {
    const socket = await firstReady(addresses, options);
    if (socket) return socket;
  }
  throw Object.assign(new Error("No entrance of the database is ready"), { code: "NO_ENTRANCE" });
}

class EntranceAgent extends https.Agent {
  createConnection(options, callback) {
    connect(options).then((socket) => callback(null, socket), callback);
  }

  keepSocketAlive(socket) {
    socket.idleSince = Date.now();
    return super.keepSocketAlive(socket);
  }

  /** In a frozen function no timer runs, and the server can close an idle connection meanwhile. */
  dropStale() {
    for (const socket of Object.values(this.freeSockets).flat()) {
      if (socket.readableEnded || Date.now() - socket.idleSince > IDLE_MS) socket.destroy();
    }
  }
}

// `fifo` passes over every destroyed connection, the default only over the oldest ones.
const agent = new EntranceAgent({ keepAlive: true, timeout: IDLE_MS, scheduling: "fifo" });

/**
 * One request, sent at most once. `timeoutMs` covers all of it, from the name to the end of the answer.
 * A redirect is an answer like any other: the site key and the session must not go along to a new address.
 */
function send(url, { method, headers, body, timeoutMs, fallbackAddresses }, read) {
  agent.dropStale();
  const signal = AbortSignal.timeout(timeoutMs);
  const [client, over] = new URL(url).protocol === "https:" ? [https, agent] : [http, http.globalAgent];
  return new Promise((resolve, reject) => {
    // A request without a connection yet does not report its own abort.
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    client
      .request(url, { method, headers, signal, agent: over, entrance: { signal, fallbackAddresses } })
      .on("error", reject)
      .on("response", (response) => read(response).then(resolve, reject))
      .end(body);
  });
}

export function post(url, options) {
  return send(url, { ...options, method: "POST" }, async (response) => {
    const status = response.statusCode;
    return { status, ok: status >= 200 && status < 300, text: await text(response) };
  });
}

/** A GET whose answer is not read yet: whoever asks reads the stream to its end or destroys it. */
export function get(url, options) {
  return send(url, { ...options, method: "GET" }, async (response) => response);
}
