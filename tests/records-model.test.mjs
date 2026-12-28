// node --test tests/records-model.test.mjs
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fieldRows, listHref, pagesOf, readDay, readQuery, readRecordId, sameLines, sizeText, textParts } from "../lib/records-model.mjs";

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
    assert.equal(sameLines(body, "21:03 참여자1: 네"), 2);
    assert.equal(sameLines(body, "21:04 참여자1: 네"), 1);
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
