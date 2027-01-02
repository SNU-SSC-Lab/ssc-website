// Whole pages of the server portal, from the built site: npm run build && node --test tests/portal.test.mjs
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { generateKeyPair } from "jose";
import { encodeFlow } from "../lib/auth/oidc.mjs";
import { member, notBuilt, silent, startPortal, unknownFunction } from "./support/portal.mjs";

const owner = { ...member, member_id: 1, role: "owner" };
const superadmin = { ...member, member_id: 2, role: "superadmin" };
const records = { result: "ok", generation: 2, generations: [2], kinds: ["session"], total: 1, records: [], copied_at: null, teams: null };

describe("the server portal", { skip: notBuilt }, () => {
  let portal;
  before(async () => { portal = await startPortal(); });
  after(() => portal?.stop());
  beforeEach(() => {
    portal.db = { web_session: [200, [member]] };
    portal.google = {};
    portal.called.length = 0;
    portal.log = "";
  });

  describe("coming back from Google", () => {
    const flow = { state: "made-up-state", nonce: "made-up-nonce", verifier: "made-up-verifier", locale: "ko" };
    const code = "made-up-code";
    const comeBack = (query = `state=${flow.state}&code=${code}`) =>
      portal.get(`/api/auth/google/callback?${query}`, { cookie: `ssc_oauth=${encodeFlow(flow)}` });
    const claims = { sub: "made-up-sub", email: "Hong@Example.test", email_verified: true, nonce: flow.nonce };
    const session = ({ headers }) => headers.getSetCookie().find((cookie) => cookie.startsWith("ssc_session="));
    /** What an organizer reads in the log. Nothing that belongs to the member may stand there. */
    const logged = () => {
      for (const secret of [code, flow.state, flow.nonce, flow.verifier, "made-up-secret", "made-up-sub", "example.test", "eyJ"]) {
        assert.ok(!portal.log.toLowerCase().includes(secret.toLowerCase()), `the log holds ${secret}`);
      }
      return portal.log.split("\n").filter((line) => line.includes("[google-login]")).join("\n");
    };

    test("a member gets a session", async () => {
      portal.google.token = async (asked) => {
        assert.equal(asked.get("code"), code);
        assert.equal(asked.get("code_verifier"), flow.verifier);
        return { id_token: await portal.idToken(claims) };
      };
      portal.db.web_login = ({ p_email }) => { assert.equal(p_email, "hong@example.test"); return [200, "ok"]; };
      const answer = await comeBack();
      assert.equal(new URL(answer.location, portal.url).pathname, "/ko/server");
      assert.match(session(answer), /^ssc_session=[\w-]{43}\.[\w-]{43}; .*HttpOnly/i);
      assert.equal(logged(), "");

      // the gateway tells this member from the others behind the same address, and an invented session from both
      const hashOf = (name) => JSON.parse(portal.called.find((call) => call.name === name).body).p_token_hash;
      const stored = hashOf("web_login");
      portal.db = { web_session: [200, [owner]] };
      const clientOf = async (cookie) => {
        portal.called.length = 0;
        await portal.get("/ko/server/me", { cookie, address: "203.0.113.7" });
        return [...new Set(portal.called.map(({ client }) => client))];
      };
      const [own, ...rest] = await clientOf(session(answer).split(";")[0]);
      assert.equal(hashOf("web_session"), stored, "the cookie opens the session that the sign-in stored");
      const invented = await clientOf("ssc_session=invented");
      assert.match(own, /^[0-9a-f]{32}$/);
      assert.deepEqual(rest, [], "every question of a page has one mark");
      assert.match(invented[0], /^[0-9a-f]{32}$/);
      assert.notEqual(own, invented[0]);
      assert.deepEqual(invented, await clientOf("ssc_session=invented-again"));
    });

    for (const [name, token, line] of [
      ["Google refuses the site", [401, { error: "invalid_client", error_description: "eyJ" }], /token: 401 invalid_client/],
      ["Google answers with a page", [200, "<html>eyJ"], /token: 200/],
      ["Google puts something else in the place of the error", [400, { error: `eyJ ${code}` }], /token: 400/],
      ["Google does not answer", silent, /token: \w+/],
      ["the ID token is signed by somebody else", async () => ({ id_token: await portal.idToken(claims, (await generateKeyPair("RS256")).privateKey) }),
        /id_token: ERR_JWS_SIGNATURE_VERIFICATION_FAILED/],
      ["the ID token belongs to another sign-in", async () => ({ id_token: await portal.idToken({ ...claims, nonce: "another" }) }), /claims: invalid_token/],
    ]) test(`${name}: the page says so and the log says why`, async () => {
      portal.google.token = token;
      const answer = await comeBack();
      assert.equal(answer.status, 307);
      assert.equal(session(answer), undefined);
      const page = await portal.get(answer.location);
      assert.equal(page.status, 200);
      assert.match(page.main, /로그인 실패\. 재시도 필요\./);
      assert.match(logged(), line);
    });

    test("a member who presses cancel is no failure, every other refusal is", async () => {
      assert.match((await comeBack(`state=${flow.state}&error=access_denied`)).location, /login=cancelled/);
      assert.equal(logged(), "");
      assert.match((await comeBack(`state=${flow.state}&error=server_error`)).location, /login=failed/);
      assert.match(logged(), /answer: server_error/);
    });

    test("a database that is away, one that reports an error and an unknown account are three answers", async () => {
      portal.google.token = async () => ({ id_token: await portal.idToken(claims) });
      for (const [answer, words] of [
        [silent, /서버 연결 실패/], [unknownFunction, /서버 오류로 로그인 실패/], [[403, { code: "42501", message: "no" }], /서버 오류로 로그인 실패/],
        [[200, "not_registered"], /등록된 부원 아님/],
      ]) {
        portal.db.web_login = answer;
        const back = await comeBack();
        assert.equal(session(back), undefined);
        assert.match((await portal.get(back.location)).main, words);
        logged();
      }
    });
  });

  test("every answer carries the headers that protect a visitor", async () => {
    for (const path of ["/ko", "/ko/server", "/ko/nope", "/schedule.ics", "/chip/chip.json", "/api/control", "/ko/server/equipment"]) {
      const { headers } = await portal.get(path);
      assert.match(headers.get("content-security-policy"), /frame-ancestors 'none'/, path);
      assert.equal(headers.get("x-content-type-options"), "nosniff", path);
      assert.equal(headers.get("referrer-policy"), "strict-origin-when-cross-origin", path);
      assert.match(headers.get("permissions-policy"), /camera=\(\)/, path);
    }
    assert.match((await portal.get("/ko/server/equipment")).headers.get("cache-control"), /no-store/);
  });

  test("a refused sign-in is told before the button, which then asks for another account", async () => {
    portal.db = {};
    const { main } = await portal.get("/ko/server?login=not_registered");
    const [title, why, button] = ["로그인 안 됨", "등록된 부원 아님", "다른 Google 계정으로 로그인"].map((words) => main.indexOf(words));
    assert.ok(title > 0 && title < why && why < button, `${title} ${why} ${button}`);
    assert.doesNotMatch((await portal.get("/ko/server")).main, /로그인 안 됨|다른 Google 계정으로/);
  });

  test("a word in the address that every object knows is no message", async () => {
    portal.db = { web_session: [200, [owner]], op_members: [200, []] };
    for (const word of ["constructor", "toString", "__proto__"]) {
      for (const path of [`/ko/server?login=${word}`, `/en/server?login=${word}`, `/ko/server/admin?result=${word}`]) {
        assert.equal((await portal.get(path, { signedIn: true })).status, 200, path);
      }
    }
  });

  test("each page tells a database that is away from one that reports an error", async () => {
    for (const path of ["/server", "/server/admin", "/server/records", "/server/records/1", "/server/equipment"]) {
      const read = async (answer) => {
        portal.db = { web_session: answer, web_records: answer, web_record: answer, web_equipment: answer };
        return (await portal.get(`/ko${path}`, { signedIn: true })).main;
      };
      for (const answer of [silent, [503, { code: "PGRST001" }]]) {
        const away = await read(answer);
        assert.match(away, /연결 실패/, path);
        assert.doesNotMatch(away, /서버 오류/, path);
      }
      const failed = await read([500, { code: "XX000", message: "made-up" }]);
      assert.match(failed, /서버 오류 \(XX000\)\. 운영진에게 문의\./, path);
      assert.doesNotMatch(failed, /연결 실패|made-up/, path);
    }
    portal.db = { web_session: [200, [owner]], op_members: unknownFunction };
    for (const path of ["/ko/server", "/ko/server/admin"]) assert.match((await portal.get(path, { signedIn: true })).main, /서버 오류 \(PGRST202\)/, path);
  });

  test("a page of the records stays the same page while the database is away", async () => {
    const path = "/ko/server/records?page=3&q=mychip";
    portal.db.web_records = silent;
    const away = await portal.get(path, { signedIn: true });
    assert.equal(away.status, 200);
    assert.match(away.main, /기록 서버 연결 실패/);
    portal.db.web_records = records;
    assert.match((await portal.get(path, { signedIn: true })).location, /\/ko\/server\/records\?q=mychip/); // there is one page only
  });

  describe("the talks in the list of records", () => {
    const talk = { id: 5, kind: "chat", title: "대화방 하루치", happened_on: "2026-12-01", division: null, files: 0 };
    const session = { id: 4, kind: "session", title: "세션 하나", happened_on: "2026-11-13", division: null, files: 0 };
    /** ssc.web_records: `isRuled` for the version that leaves the talks out of a list without a kind. */
    const list = (isRuled, isOrganizer) => ({ p_kind }) => {
      const all = isRuled && !(isOrganizer && p_kind === "chat") ? [session] : [talk, session];
      const found = all.filter(({ kind }) => kind === (p_kind ?? kind));
      return [200, { ...records, kinds: isRuled && !isOrganizer ? ["session"] : ["chat", "session"], total: found.length, records: found,
        teams: isOrganizer ? [] : null, ...(isRuled ? { left_out: ["chat"] } : {}) }];
    };
    const open = async (isRuled, isOrganizer, query = "") => {
      portal.db = { web_session: [200, [isOrganizer ? owner : member]], web_records: list(isRuled, isOrganizer) };
      return (await portal.get(`/ko/server/records${query}`, { signedIn: true })).main;
    };
    const elsewhere = /대화는 이 목록에 없음\. 동아리 PC에 연결한 AI 도구로 검색\./;

    test("a database without the rule lists them, and the page says nothing else", async () => {
      for (const isOrganizer of [false, true]) {
        const page = await open(false, isOrganizer);
        assert.match(page, /대화방 하루치/);
        assert.match(page, />전체</);
        assert.doesNotMatch(page, /대화 제외 전체|목록에 없음/);
        assert.match(await open(false, isOrganizer, "?kind=chat"), /대화방 하루치/);
      }
    });

    test("a member reads where to search them, also at an old address", async () => {
      const page = await open(true, false);
      assert.match(page, elsewhere);
      assert.match(page, /세션 하나/);
      const old = await open(true, false, "?kind=chat");
      assert.match(/<p class="empty-state">.*?<\/p>/.exec(old)[0], elsewhere);
      assert.doesNotMatch(old, /조건에 맞는 기록 없음/);
    });

    test("an organizer finds them under their kind, and the other choice says that they are not in it", async () => {
      const page = await open(true, true);
      assert.match(page, />대화 제외 전체</);
      assert.doesNotMatch(page, /대화방 하루치|목록에 없음/);
      const talks = await open(true, true, "?kind=chat");
      assert.match(talks, /대화방 하루치/);
      assert.match(talks, />대화 제외 전체</);
      assert.doesNotMatch(talks, /조건에 맞는 기록 없음|목록에 없음/);
    });
  });

  describe("the address of a record", () => {
    const line = (id, generation, title) => ({ id, kind: "session", title, happened_on: `2026-0${generation + 4}-13`, division: null, files: 0 });
    const lines = { 1: line(11, 1, "1기의 세션"), 2: line(4, 2, "2기의 세션") };
    const found = { ...lines[1], result: "ok", generation: 1, fields: {}, body: "기록의 본문", files: [], related: [], url: null, gone: false, copied_at: "2026-12-31T00:00:00Z" };
    const open = async (path) => {
      portal.called.length = 0;
      portal.db = {
        web_session: [200, [member]], web_record: ({ p_record }) => [200, p_record === 11 ? found : { result: "not_found" }],
        web_records: ({ p_generation }) => [200, { ...records, generation: p_generation ?? 2, generations: [2, 1], records: [lines[p_generation ?? 2]] }],
      };
      const { main } = await portal.get(path, { signedIn: true });
      for (const name of ["web_record", "web_records"]) assert.ok(portal.called.filter((called) => called.name === name).length <= 1, `${path} asks ${name} once`);
      return main;
    };

    test("shows it beside the list it belongs to, also when the address does not say which", async () => {
      for (const query of ["", "?generation=1"]) {
        const page = await open(`/ko/server/records/11${query}`);
        assert.match(page, /기록의 본문/, query);
        assert.match(page, /<a[^>]*aria-current="page"[^>]*href="\/ko\/server\/records\/11\?generation=1"|<a[^>]*href="\/ko\/server\/records\/11\?generation=1"[^>]*aria-current="page"/, query);
      }
      const other = await open("/ko/server/records/11?generation=2");
      assert.match(other, /기록의 본문/);
      assert.match(other, /2기의 세션/);
    });

    test("a record that is hidden, missing or misspelled is the same page, and none of them is on the list alone", async () => {
      const [hidden, misspelled] = [await open("/ko/server/records/99"), await open("/ko/server/records/abc")];
      for (const page of [hidden, misspelled]) assert.match(page, /열 수 없는 기록/);
      assert.doesNotMatch(await open("/ko/server/records"), /열 수 없는 기록|기록의 본문/);
    });
  });

  test("a locker is told only by its own address, never in the page", async () => {
    const id = "10000000-0000-4000-8000-000000000001", locker = { location: "made-up shelf", passcode: "made-up code" };
    const loan = { id, item_id: 1, starts_on: "2026-12-30", ends_on: "2027-01-05", status: "picked_up", pickup_until: null, pickup_refusal: null, locker };
    const board = { id: 1, model: "Board", case_label: "A", has_cable: true, condition: "available", refusal: null, note: null, asset_code: null, updated_at: null, reservations: [] };
    portal.db.web_equipment = [200, { result: "ok", today: "2027-01-01", refusal: "limit_reached", my_reservations: [loan], items: [board] }];
    const { html } = await portal.get("/ko/server/equipment", { signedIn: true });
    assert.match(html, /Board 케이스 A/);
    assert.doesNotMatch(html, /made-up shelf|made-up code/);
    assert.match((await portal.get(`/api/equipment/locker/${id}`, { signedIn: true })).html, /made-up shelf/);
  });

  test("the reservation card does not claim that reservations are open", async () => {
    const { main } = await portal.get("/ko/server", { signedIn: true });
    assert.match(main, /TCAD 예약/);
    assert.doesNotMatch(main, />열림</);
  });

  describe("the home", () => {
    const home = async (db, options = { signedIn: true }) => { portal.db = db; return (await portal.get("/ko/server", options)).main; };

    test("goes on when one question fails, and says which one", async () => {
      const page = await home({ web_session: [200, [member]], web_machines: silent, web_equipment: [500, { code: "XX000", message: "made-up" }], web_records: records });
      assert.match(page, /예약 서버 연결 실패/);
      assert.match(page, /서버 오류 \(XX000\)\. 운영진에게 문의\./);
      assert.match(page, /조건에 맞는 기록 없음/);
      assert.match(page, /TCAD 예약 안내서/);
      assert.doesNotMatch(page, /made-up/);
    });

    test("tells a member without a server account what is missing, and does not ask for the PC", async () => {
      const page = await home({ web_session: [200, [{ ...member, linux_account: null }]] });
      assert.match(page, /배정 대기/);
      assert.match(page, /서버 계정 배정 후 예약 가능/);
      assert.ok(!portal.called.some(({ name }) => name === "web_machines"));
    });

    test("shows the division and the generation once the database answers them", async () => {
      assert.doesNotMatch(await home({ web_session: [200, [member]] }), />분과<|>기수</);
      const page = await home({ web_session: [200, [{ ...member, division: "Digital", generation: 2 }]] });
      assert.match(page, />Digital</);
      assert.match(page, />2기</);
    });

    test("offers a visitor the sign-in and the guide, and asks the database nothing", async () => {
      const page = await home({}, {});
      assert.match(page, /href="\/api\/auth\/google\/login\?locale=ko"/);
      assert.match(page, /TCAD 예약 안내서/);
      assert.equal(portal.called.filter(({ kind }) => kind === "rpc").length, 0);
    });
  });

  test("a guide is open to everybody, with the menu for a member, also while the database is away", async () => {
    const read = async (session, options) => { portal.db = { web_session: session }; return (await portal.get("/ko/server/guides/tcad", options)).html; };
    for (const page of [await read([200, []], {}), await read(silent, { signedIn: true })]) {
      assert.match(page, /예약해야 켜져요/);
      assert.doesNotMatch(page, /로그아웃/);
    }
    assert.match(await read([200, [member]], { signedIn: true }), /로그아웃/);
  });

  test("the menu bar says who is signed in and has the groups of that tier, also for the pages that ask afterwards", async () => {
    const bar = (html) => html.match(/<header\b[\s\S]*?<\/header>/)[0];
    const asked = async (who) => { portal.db = { web_session: [200, who ? [who] : []] }; return JSON.parse((await portal.get("/api/session?locale=ko", { signedIn: true })).html).signed; };
    const keys = (signed) => signed.groups.map(({ key }) => key);

    assert.equal(await asked(null), null);
    const plain = await asked(member);
    assert.deepEqual([plain.name, plain.isExecutive, keys(plain)], ["홍길동", false, ["reserve", "club"]]);
    assert.doesNotMatch(JSON.stringify(plain), /admin|control/);
    assert.match(JSON.stringify(await asked(owner)), /server\/admin/);
    assert.doesNotMatch(JSON.stringify(await asked(owner)), /server\/control/);
    assert.match(JSON.stringify(await asked(superadmin)), /server\/control/);
    assert.equal((await asked(owner)).isExecutive, true);

    portal.db = { web_session: [200, [member]] };
    const page = bar((await portal.get("/ko/server/guides/tcad", { signedIn: true })).html);
    for (const word of ["홍길동", "SSC 멤버", "/ko/server/reserve", "/ko/server/equipment", "/ko/server/papers"]) assert.ok(page.includes(word), word);
    assert.doesNotMatch(page, /회원 관리|컨트롤|멤버 로그인/);
    portal.db = { web_session: [200, [owner]] };
    assert.match(bar((await portal.get("/ko/server/guides/tcad", { signedIn: true })).html), /SSC 임원/);
  });

  test("my page tells a member the rights of their own tier and of no other, and what they have going on", async () => {
    const read = async (who, db = {}) => { portal.db = { web_session: [200, [who]], ...db }; return (await portal.get("/ko/server/me", { signedIn: true })).main; };
    const plain = await read(member, { web_my_papers: unknownFunction, web_equipment: silent });
    for (const word of ["홍길동", "hong@example.test", "ssc07", "부원", "Paper 등록과 댓글", "사이트 오류 제보", "권한 문의", "Paper 준비 중"]) assert.ok(plain.includes(word), word);
    assert.doesNotMatch(plain, /컨트롤|관리자 지정|등급 변경|다른 부원의 예약/);
    assert.match(await read(owner), /임원[^]*다른 부원의 예약 종료/);
    assert.doesNotMatch(await read(owner), /컨트롤 모듈<\/li>/);
    assert.match(await read(superadmin), /책임자[^]*컨트롤 모듈<\/li>/);
    portal.db = { web_session: [200, []] };
    assert.match((await portal.get("/ko/server/me", { signedIn: true })).location, /\/ko\/server$/);
  });

  test("the control page is there for a superadmin only", async () => {
    portal.db = { web_session: [200, [superadmin]], op_cockpit: unknownFunction };
    const early = await portal.get("/ko/server/control", { signedIn: true });
    assert.equal(early.status, 200);
    assert.match(early.main, /DB 함수 오류 \(PGRST202\)/);
    portal.db = { web_session: [200, [owner]], op_cockpit: unknownFunction };
    assert.equal((await portal.get("/ko/server/control", { signedIn: true })).status, 404);
    portal.db = { web_session: [200, [owner]], op_cockpit: [403, { code: "42501", message: "no" }] };
    assert.equal((await portal.get("/ko/server/control", { signedIn: true })).status, 404);
    portal.db = { web_session: silent, op_cockpit: silent };
    const away = await portal.get("/ko/server/control", { signedIn: true });
    assert.equal(away.status, 200);
    assert.doesNotMatch(away.main, /컨트롤/);
  });
});
