// The Paper pages, the files and the upload, from the built site: npm run build && node --test tests/papers.test.mjs
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { member, notBuilt, silent, startPortal, unknownFunction } from "./support/portal.mjs";

const PDF = "a".repeat(64), PAGE = "b".repeat(64), SECRET_PAGE = "c".repeat(64);
const file = (sha256, media_type = "image/webp") => ({ sha256, name: "이름.webp", media_type, bytes: 4, ready: true });
// everything that belongs to members has a word of its own, so that a page can be searched for it
const paper = {
  id: 1, kind: "poster", state: "public", title: "공개 포스터 <i>제목</i>", title_en: "The public poster", authors: "저자 한 사람", venues: ["경진대회"], venues_en: [],
  happened_on: "2026-11-27", background: "연구의 배경", facts: [{ label: "공정", value: "0.5 μm" }], project: "mychip-2026-fall",
  files: { pdf: file(PDF, "application/pdf"), page: file(PAGE), thumbnail: null },
  mine: false, owner_name: "올린사람이름", comment_count: 7391, missing: [], taken_down_reason: null,
};
const secret = { ...paper, id: 2, state: "members", title: "부원만의 제목", title_en: null, files: { ...paper.files, page: file(SECRET_PAGE) } };
const comment = { id: "20000000-0000-4000-8000-000000000001", name: "댓글쓴이", text: "댓글본문 <img src=x>", at: "2026-12-01T03:00:00Z", by_owner: true, mine: false, can_delete: false, deleted: false, replies: [] };
const MEMBERS_ONLY = ["올린사람이름", "7391", "댓글쓴이", "댓글본문", "부원만의 제목", SECRET_PAGE];

describe("papers", { skip: notBuilt }, () => {
  let portal;
  before(async () => { portal = await startPortal({ withFiles: true }); });
  after(() => portal?.stop());
  beforeEach(() => {
    // this database says too much: it never looks at the session
    portal.db = {
      web_session: [200, [member]],
      web_papers: { result: "ok", total: 2, papers: [paper, secret] },
      web_paper: ({ p_paper }) => ({ result: "ok", paper: p_paper === 2 ? secret : paper, comments: [comment] }),
    };
    portal.files = {};
    portal.called.length = 0;
  });
  const asked = (name) => portal.called.filter((call) => call.name === name).map(({ body }) => JSON.parse(body));

  describe("a visitor", () => {
    test("gets public papers, and nothing of the members anywhere in the page", async () => {
      for (const [path, title] of [["/ko/papers", "공개 포스터"], ["/ko/papers/1", "공개 포스터"], ["/en/papers", "The public poster"], ["/en/papers/1", "The public poster"]]) {
        const { status, html, main } = await portal.get(path);
        assert.equal(status, 200, path);
        assert.match(main, new RegExp(title), path);
        for (const word of MEMBERS_ONLY) assert.ok(!html.includes(word), `${path} holds ${word}`);
        assert.doesNotMatch(main, /server\/papers/, path);
      }
      assert.deepEqual([...new Set(asked("web_papers").map(({ p_token_hash }) => p_token_hash))], [null]);
    });

    test("does not cost a question each: the answer of the minute is for all of them, and for nobody with a session", async () => {
      for (let i = 0; i < 12; i++) for (const path of ["/ko/papers?kind=poster", "/ko/papers/4"]) assert.equal((await portal.get(path)).status, 200);
      for (const name of ["web_papers", "web_paper"]) assert.ok([1, 2].includes(asked(name).length), `${name}: ${asked(name).length}`); // two when a minute began
      portal.called.length = 0;
      for (let i = 0; i < 3; i++) await portal.get("/ko/papers?kind=poster", { signedIn: true });
      assert.equal(asked("web_papers").length, 3);
    });

    test("finds a paper as soon as it is there", async () => {
      portal.db.web_paper = { result: "not_found" };
      assert.equal((await portal.get("/ko/papers/5")).status, 404);
      portal.db.web_paper = { result: "ok", paper, comments: null };
      assert.equal((await portal.get("/ko/papers/5")).status, 200);
    });

    test("does not learn that a paper for members exists", async () => {
      const hidden = await portal.get("/ko/papers/2");
      portal.db.web_paper = { result: "not_found" };
      const missing = await portal.get("/ko/papers/7");                    // not 2: that answer is kept for a minute
      for (const { status, html } of [hidden, missing]) {
        assert.equal(status, 404);
        for (const word of MEMBERS_ONLY) assert.ok(!html.includes(word), word);
      }
      for (const wrong of ["0", "x", "1e3", "-1", "9".repeat(20)]) assert.equal((await portal.get(`/ko/papers/${wrong}`)).status, 404, wrong);
    });

    test("with a session that ran out is still a visitor", async () => {
      portal.db.web_session = [200, []];
      for (const path of ["/ko/papers", "/ko/papers/1"]) {
        const { html } = await portal.get(path, { signedIn: true });
        for (const word of MEMBERS_ONLY) assert.ok(!html.includes(word), `${path} holds ${word}`);
      }
      assert.match((await portal.get("/ko/server/papers", { signedIn: true })).location, /\/ko\/server$/);
      assert.match((await portal.get("/ko/server/papers")).location, /\/ko\/server$/);
    });
  });

  test("a member gets the counts, the comments as plain text and the papers for members", async () => {
    const list = await portal.get("/ko/papers", { signedIn: true });
    for (const word of ["7391", "부원만의 제목", SECRET_PAGE]) assert.ok(list.main.includes(word), word);
    const one = await portal.get("/ko/papers/1", { signedIn: true });
    for (const word of ["올린사람이름", "댓글쓴이", "댓글본문 &lt;img src=x&gt;", "공개 포스터 &lt;i&gt;제목"]) assert.ok(one.main.includes(word), word);
    assert.doesNotMatch(one.main, /<i>제목|<img src=x/);
    assert.equal((await portal.get("/ko/papers/2", { signedIn: true })).status, 200);
  });

  test("a member whom the database cannot name right now is not told that the paper does not exist", async () => {
    portal.db.web_session = silent;
    const { status, html } = await portal.get("/ko/papers/2", { signedIn: true });
    assert.equal(status, 200);
    for (const word of MEMBERS_ONLY) assert.ok(!html.includes(word), word);
  });

  test("a database that is away does not take a public paper out of the search engines", async () => {
    portal.db.web_paper = silent;
    const { status, html } = await portal.get("/ko/papers/6");           // nobody asked for it before, so nothing is kept
    assert.equal(status, 200);
    assert.doesNotMatch(html, /noindex/);
  });

  test("the picture optimizer, which would keep a copy for hours, does not take files of papers", async () => {
    assert.equal((await portal.get(`/_next/image?url=${encodeURIComponent(`/file/${PAGE}`)}&w=640&q=75`)).status, 400);
  });

  test("search engines get the public papers in both languages and no other", async () => {
    const { html } = await portal.get("/ko/papers/1");
    assert.match(html, /<link rel="canonical" href="https:\/\/www\.snussc\.com\/ko\/papers\/1"/);
    assert.match(html, /hrefLang="en" href="https:\/\/www\.snussc\.com\/en\/papers\/1"/i);
    assert.doesNotMatch(html, /<meta name="robots" content="noindex/);
    const hidden = (await portal.get("/ko/papers/2", { signedIn: true })).html;
    assert.match(hidden, /<meta name="robots" content="noindex, nofollow"/);
    assert.doesNotMatch(/<title>[^<]*/.exec(hidden)[0], /부원만의/); // the club shares computers, and tabs show titles
    assert.match((await portal.get("/sitemap.xml")).html, /snussc\.com\/ko\/papers</);
  });

  test("a database without papers yet gets a calm page, and one that is away its own words", async () => {
    // PostgREST names the function it does not have; the nginx in front of an older database only says 404
    for (const answer of [unknownFunction, [404, "no"]]) {
      portal.db = { web_session: [200, [member]], web_papers: answer, web_paper: answer, web_my_papers: answer };
      for (const path of ["/ko/papers", "/ko/papers/1", "/ko/server/papers"]) {
        const { status, main } = await portal.get(path, { signedIn: true });
        assert.equal(status, 200, path);
        assert.match(main, /Paper 준비 중/, path);
        assert.doesNotMatch(main, /서버 오류|PGRST/, path);
      }
    }
    portal.db = { web_session: [200, [member]], web_papers: silent, web_paper: silent, web_my_papers: silent };
    for (const path of ["/ko/papers", "/ko/papers/1", "/ko/server/papers"]) assert.match((await portal.get(path, { signedIn: true })).main, /Paper 서버 연결 실패/, path);
  });

  describe("a file", () => {
    const answer = (over) => ({ result: "ok", name: "그림 (1).webp", media_type: "image/webp", bytes: 4, public: true, ...over });

    test("that everybody may see is kept for an hour, one of the members nowhere", async () => {
      portal.files[PAGE] = "RIFF";
      for (const [isPublic, expected] of [[true, /^public, max-age=3600/], [false, /^private, no-store$/]]) {
        portal.db.web_file = answer({ public: isPublic });
        const { status, headers, html } = await portal.get(`/file/${PAGE}`, { signedIn: !isPublic });
        assert.equal(status, 200);
        assert.equal(html, "RIFF");
        assert.equal(headers.get("content-type"), "image/webp");
        assert.equal(headers.get("x-content-type-options"), "nosniff");
        assert.match(headers.get("cache-control"), expected);
      }
      assert.deepEqual(asked("web_file").map(({ p_token_hash }) => p_token_hash === null), [true, false]);
    });

    test("that is a PDF comes from the files server, at an address that no cache keeps", async () => {
      portal.db.web_file = answer({ media_type: "application/pdf", name: "포스터.pdf" });
      const { status, location, headers } = await portal.get(`/file/${PDF}`);
      assert.equal(status, 307);
      assert.equal(headers.get("cache-control"), "private, no-store");
      const to = new URL(location);
      assert.equal(to.pathname, `/files/${PDF}`);
      assert.equal(to.searchParams.get("name"), "포스터.pdf");
      assert.ok(to.searchParams.get("signature"));
    });

    test("that is not there, or not for the caller, is only missing", async () => {
      portal.db.web_file = { result: "not_found" };
      const { status, headers, html } = await portal.get(`/file/${PAGE}`);
      assert.deepEqual([status, headers.get("cache-control"), html], [404, "private, no-store", ""]);
      portal.called.length = 0;
      for (const wrong of ["x", PAGE.toUpperCase(), `${PAGE}0`, "https:%2F%2Fexample.test"]) assert.equal((await portal.get(`/file/${wrong}`)).status, 404, wrong);
      assert.deepEqual(portal.called, []);
      portal.db.web_file = answer(); // the database knows it, the disk does not
      const lost = await portal.get(`/file/${PAGE}`);
      assert.deepEqual([lost.status, lost.headers.get("cache-control")], [503, "private, no-store"]);
    });
  });

  describe("the upload of a part", () => {
    const good = { paper: "1", slot: "pdf", sha256: PDF, part: "1" };
    const send = (over = {}, { origin = portal.url, cookie = "ssc_session=made-up-session", body = "%PDF-" } = {}) =>
      fetch(`${portal.url}/api/papers/upload?${new URLSearchParams({ ...good, ...over })}`, { method: "POST", body, headers: { ...(origin && { origin }), ...(cookie && { cookie }) } })
        .then(async (response) => ({ status: response.status, ...(await response.json()) }));

    test("hands the bytes over as base64 with the session", async () => {
      portal.db.web_paper_upload_part = { result: "saved" };
      assert.deepEqual(await send(), { status: 200, result: "saved" });
      const [{ p_token_hash, ...args }] = asked("web_paper_upload_part");
      assert.match(p_token_hash, /^\\x[0-9a-f]{64}$/);
      assert.deepEqual(args, { p_paper: 1, p_slot: "pdf", p_sha256: PDF, p_part: 1, p_content: Buffer.from("%PDF-").toString("base64") });
    });

    test("is refused before the database is asked", async () => {
      assert.deepEqual(await send({}, { cookie: "" }), { status: 401, result: "signed_out" });
      for (const origin of ["https://example.test", "null", ""]) assert.equal((await send({}, { origin })).status, 403, origin);
      for (const over of [{ slot: "exe" }, { paper: "x" }, { sha256: "../../etc" }, { part: "0" }]) assert.deepEqual(await send(over), { status: 400, result: "invalid" });
      const most = 2 * 2 ** 20;
      assert.deepEqual(await send({}, { body: Buffer.alloc(most + 1) }), { status: 413, result: "too_large", limit: most });
      assert.equal(asked("web_paper_upload_part").length, 0);
    });

    test("tells a session that ran out from a database that is away", async () => {
      portal.db.web_paper_upload_part = [403, { code: "42501", message: "no" }];
      assert.deepEqual(await send(), { status: 401, result: "signed_out" });
      portal.db.web_paper_upload_part = silent;
      assert.deepEqual(await send(), { status: 503, result: "unreachable" });
    });
  });
});
