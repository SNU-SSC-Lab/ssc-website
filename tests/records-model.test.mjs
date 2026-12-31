// node --test tests/records-model.test.mjs
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fieldRows, keyed, linesOf, listHref, pagesOf, readDay, readQuery, readRecordId, sizeText, talksIn, textParts } from "../lib/records-model.mjs";

describe("the text of a record", () => {
  const links = (text) => textParts(text).filter((part) => part.href).map((part) => part.href);

  test("comes out letter by letter, and only http and https become links", () => {
    for (const text of [
      "<script>alert(1)</script> <img src=x onerror=alert(1)>", "javascript:alert(1)", "[a](javascript:alert(1))", "JaVaScRiPt://x%0Aalert(1)",
      "data:text/html,<b>x</b> vbscript:x file:///etc/passwd ftp://example.com //example.com", "http:// https://", "",
    ]) {
      assert.equal(textParts(text).map((part) => part.text).join(""), text);
      assert.deepEqual(links(text), [], text);
    }
    assert.deepEqual(links("http://a.example/x 와 https://b.example"), ["http://a.example/x", "https://b.example"]);
  });

  test("a link ends where the sentence goes on", () => {
    for (const [text, href] of [
      ["https://a.example/x를 보면", "https://a.example/x"],
      ["(https://a.example/x).", "https://a.example/x"],
      ["[글](https://a.example/x_(y)), 다음", "https://a.example/x_(y)"],
      ["<https://a.example/x?a=1&b=2|이름>", "https://a.example/x?a=1&b=2"],
      ["\"https://a.example\"", "https://a.example"],
      ["javascript:https://a.example/x", "https://a.example/x"],
    ]) assert.deepEqual(links(text), [href], text);
  });

  test("a link is shown as it was written", () => {
    assert.deepEqual(textParts("글 https://A.example/%ED%95%9C 끝"), [
      { text: "글 ", href: null }, { text: "https://A.example/%ED%95%9C", href: "https://A.example/%ED%95%9C" }, { text: " 끝", href: null },
    ]);
  });

  test("the database removes every line with the same text, wherever it is indented", () => {
    const body = "21:03 참여자1: 네\n  21:03 참여자1: 네\r\n21:04 참여자1: 네\n21:03 참여자1: 네네";
    assert.deepEqual(linesOf(body).map((line) => line.same), [2, 2, 1, 1]);
    assert.equal(linesOf(body).map((line) => line.text).join("\n"), body);
  });

  test("a line keeps its key when the record is copied anew, so an open confirmation never moves to another line", () => {
    const keys = (body) => Object.fromEntries(linesOf(body).map((line) => [line.key, line.text]));
    const before = keys("지울 줄\n남길 줄\n같은 줄\n같은 줄"), after = keys("새 줄\n남길 줄\n지울 줄\n같은 줄");
    assert.equal(Object.keys(before).length, 4);
    for (const [key, text] of Object.entries(before)) assert.ok(after[key] === undefined || after[key] === text, key);
    assert.equal(Object.values(after).filter((text) => text === "지울 줄").length, 1);
    assert.ok(Object.entries(before).find(([, text]) => text === "지울 줄")[0] in after);
  });

  test("a file keeps its key when another one leaves, also beside a second copy of itself", () => {
    const [a, b, a2] = [{ sha256: "a" }, { sha256: "b" }, { sha256: "a" }];
    const all = keyed([a, b, a2], (file) => file.sha256), rest = keyed([b], (file) => file.sha256);
    assert.equal(new Set(all.map(({ key }) => key)).size, 3);
    assert.equal(rest[0].key, all[1].key);
  });

  test("8,000 lines are counted at once", () => {
    const body = Array.from({ length: 8000 }, (_, i) => `21:03 참여자1: ${i}`).join("\n");
    const began = performance.now();
    linesOf(body);
    assert.ok(performance.now() - began < 200);
  });
});

describe("the size of a file", () => {
  test("is short", () => {
    assert.deepEqual([0, 10, 850_000, 999_999, 4_210_331, 210_000_000].map(sizeText), ["0 KB", "1 KB", "850 KB", "1000 KB", "4.2 MB", "210.0 MB"]);
  });
});

describe("the fields of a record", () => {
  test("are rows of text without the empty ones", () => {
    assert.deepEqual(
      fieldRows({ Day: "Friday", Projects: ["A", "B"], Count: 0, Done: false, Empty: "", None: null, List: [] }),
      [["Day", "Friday"], ["Projects", "A, B"], ["Count", "0"], ["Done", "false"]],
    );
  });
});

describe("the address of the list", () => {
  test("asks for what it says, and anything strange is left out", () => {
    assert.deepEqual(readQuery({}), { generation: null, kind: null, words: "", page: 1 });
    assert.deepEqual(readQuery({ generation: "2", kind: "chat", q: "  타이밍 ", page: "3" }), { generation: 2, kind: "chat", words: "타이밍", page: 3 });
    assert.deepEqual(readQuery({ generation: "2 or 1", kind: "secret", q: "a\u0000b", page: "-1" }), { generation: null, kind: null, words: "ab", page: 1 });
    assert.deepEqual(readQuery({ generation: ["1", "2"], page: "99999999999" }), { generation: 1, kind: null, words: "", page: 1 });
    assert.equal(readQuery({ q: "가".repeat(5000) }).words.length, 200);
  });

  test("goes out as it comes in", () => {
    const query = { generation: 1, kind: "photos", words: "a&b=1 한글", page: 2 };
    const url = new URL(listHref("ko", query), "https://example.com");
    assert.equal(url.pathname, "/ko/server/records");
    assert.deepEqual(readQuery(Object.fromEntries(url.searchParams)), query);
    assert.equal(listHref("en", readQuery({})), "/en/server/records");
  });

  test("a page has 30 records", () => {
    assert.deepEqual([0, 1, 30, 31, 5000].map(pagesOf), [1, 1, 1, 2, 167]);
  });
});

test("the talks are where the database puts them, before and after its rule about them", () => {
  const member = { teams: null }, organizer = { teams: [] };
  assert.equal(talksIn({ ...member, kinds: ["chat", "session"] }), "listed");
  assert.equal(talksIn({ ...organizer, kinds: ["chat", "session"] }), "listed");
  assert.equal(talksIn({ ...member, kinds: ["session"], left_out: ["chat"] }), "elsewhere");
  assert.equal(talksIn({ ...organizer, kinds: ["chat", "session"], left_out: ["chat"] }), "apart");
});

describe("what an address or a form names", () => {
  test("a record", () => {
    assert.equal(readRecordId("12"), 12);
    for (const bad of ["0", "-1", "1.5", "abc", "1e3", "", " 1", "99999999999999999999", null]) assert.equal(readRecordId(bad), null, String(bad));
  });

  test("a day", () => {
    assert.equal(readDay("2026-12-29"), "2026-12-29");
    for (const bad of ["", "2026-02-30", "2026-13-01", "29/12/2026", "2026-12-29T00:00", null]) assert.equal(readDay(bad), null, String(bad));
  });
});
