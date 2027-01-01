import assert from "node:assert/strict";
import { test } from "node:test";
import {
  draftOf, fieldsOf, forVisitor, isNotThere, pageSize, papersHref, readPaperRequest, readPapersQuery, readPartAddress, thumbCut, thumbOf,
  titleOf, venuesOf, webpName,
} from "../lib/papers-model.mjs";

const uuid = "10000000-0000-4000-8000-000000000001", sha = "a".repeat(64);
const file = (sha256, ready = true) => ({ sha256, name: "a", media_type: "image/webp", bytes: 9, ready });
const paper = {
  id: 1, kind: "poster", state: "public", title: "제목", title_en: null, authors: "홍길동", venues: ["가", "나"], venues_en: [], happened_on: "2026-11-27",
  background: null, facts: [{ label: "공정", value: "0.5 μm" }], project: null, files: { pdf: file(sha), page: file("b".repeat(64)), thumbnail: null },
  mine: true, owner_name: "부원 A", comment_count: 3, missing: [], taken_down_reason: null,
};

test("the address of the list goes both ways and forgets what it does not know", () => {
  assert.deepEqual(readPapersQuery({ kind: "poster", page: "3" }), { kind: "poster", page: 3 });
  assert.deepEqual(readPapersQuery({ kind: ["report", "x"], page: "0" }), { kind: "report", page: 1 });
  for (const kind of ["constructor", "", "<b>"]) assert.equal(readPapersQuery({ kind }).kind, null);
  assert.equal(papersHref("ko", { kind: "poster", page: 2 }), "/ko/papers?kind=poster&page=2");
  assert.equal(papersHref("en", {}), "/en/papers");
});

test("a visitor gets a public paper without anything of the members, and no other paper", () => {
  const seen = forVisitor(paper);
  for (const key of ["owner_name", "comment_count", "missing", "taken_down_reason"]) assert.equal(seen[key], null, key);
  assert.equal(seen.mine, false);
  assert.equal(seen.title, paper.title);
  for (const state of ["draft", "members", "taken_down"]) assert.equal(forVisitor({ ...paper, state }), null, state);
});

test("English falls back to Korean, and the small picture to the large one", () => {
  assert.equal(titleOf(paper, "en"), "제목");
  assert.equal(titleOf({ ...paper, title_en: "Title" }, "en"), "Title");
  assert.equal(titleOf({ ...paper, title_en: "Title" }, "ko"), "제목");
  assert.deepEqual(venuesOf(paper, "en"), ["가", "나"]);
  assert.equal(thumbOf(paper), `/file/${"b".repeat(64)}`);
  assert.equal(thumbOf({ ...paper, files: { ...paper.files, page: file(sha, false) } }), null);
});

test("the form gives back what it was given, without the empty lines", () => {
  const draft = draftOf(paper);
  assert.equal(draft.venues, "가\n나");
  const fields = fieldsOf({ ...draft, venues: " 가 \n\n나\n", facts: [...draft.facts, { label: " ", value: "" }, { label: "칩", value: "" }] });
  assert.deepEqual(fields.venues, ["가", "나"]);
  assert.deepEqual(fields.facts, [{ label: "공정", value: "0.5 μm" }, { label: "칩", value: "" }]); // half a fact is refused, not lost
  assert.deepEqual(Object.keys(fields).sort(), ["authors", "background", "facts", "happened_on", "kind", "project", "title", "title_en", "venues", "venues_en"]);
});

test("a request of the browser becomes a function of the database only if it has the shape of one", () => {
  const fields = fieldsOf(draftOf(paper));
  const [name, args] = readPaperRequest({ do: "create", request: uuid, fields: { ...fields, state: "public", owner_name: "x" } });
  assert.equal(name, "web_paper_create");
  assert.deepEqual(args.p_fields, fields);
  assert.deepEqual(readPaperRequest({ do: "state", paper: 3, state: "public" }), ["web_paper_set_state", { p_paper: 3, p_state: "public" }]);
  assert.deepEqual(readPaperRequest({ do: "read", id: null }), ["web_paper_comments_read", { p_id: null }]);
  assert.deepEqual(readPaperRequest({ do: "comment", paper: 3, id: uuid, text: "글", parent: null })[1], { p_paper: 3, p_id: uuid, p_text: "글", p_parent: null });
  for (const wrong of [
    null, "x", {}, { do: "constructor" }, { do: "delete" }, { do: "delete", paper: "1; drop" }, { do: "state", paper: 3, state: "taken_down" },
    { do: "create", request: "1", fields }, { do: "read" }, { do: "comment", paper: 3, id: uuid, text: "글" }, { do: "comment", paper: 3, id: uuid, text: " ", parent: null },
    { do: "take_down", paper: 3, reason: "x" }, { do: "upload", paper: 3, slot: "exe", name: "a", sha256: sha, bytes: 1 },
    { do: "upload", paper: 3, slot: "pdf", name: "a", sha256: sha.toUpperCase(), bytes: 1 }, { do: "upload", paper: 3, slot: "pdf", name: "a", sha256: sha, bytes: 0 },
  ]) assert.equal(readPaperRequest(wrong) || null, null, JSON.stringify(wrong));
});

test("a part goes only to a place that exists", () => {
  const read = (over) => readPartAddress(new URLSearchParams({ paper: "3", slot: "pdf", sha256: sha, part: "10", ...over }));
  assert.deepEqual(read({}), { p_paper: 3, p_slot: "pdf", p_sha256: sha, p_part: 10 });
  for (const over of [{ paper: "0" }, { slot: "exe" }, { sha256: "../x" }, { part: "0" }, { part: "1.5" }, { part: "100" }]) assert.equal(read(over), null, JSON.stringify(over));
});

test("the pictures keep their shape, and the small one shows the top", () => {
  assert.deepEqual(pageSize(1000, 1414), { width: 1000, height: 1414 });
  assert.deepEqual(pageSize(7016, 9933), { width: 2000, height: 2832 });
  assert.deepEqual(pageSize(900, 60000), { width: 90, height: 6000 });
  assert.deepEqual(thumbCut(2000, 2828), { x: 0, y: 0, width: 2000, height: 2000 / 1.5, to: { width: 720, height: 480 } });
  assert.deepEqual(thumbCut(3000, 1000), { x: 750, y: 0, width: 1500, height: 1000, to: { width: 720, height: 480 } });
  assert.deepEqual(thumbCut(300, 400).to, { width: 300, height: 200 });
});

test("a kept picture has a name of its own", () => {
  assert.equal(webpName("포스터 최종.PNG"), "포스터 최종.webp");
  assert.equal(webpName("v1.2"), "v1.2.webp");
  assert.equal(webpName("\u0000.png"), "page.webp");
  assert.ok(webpName("가".repeat(400)).length <= 200);
});

test("a database without these functions is told from one that is away", () => {
  assert.ok(isNotThere("PGRST202") && isNotThere("404"));
  assert.ok(!isNotThere(null) && !isNotThere("XX000"));
});
