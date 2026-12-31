// node --test tests/guides.test.mjs
// SSC_TCAD_CLONE=/path/to/ssc-tcad node --test tests/guides.test.mjs   also compares the TCAD guide with its source
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { guides } from "../content/guides/index.ts";
import { allSections, pictureFile } from "../lib/guide.ts";
import { helpSection, reserveCopy } from "../lib/reserve-copy.ts";

const root = new URL("../", import.meta.url);

test("every guide file is in the list, under its own name", () => {
  const files = readdirSync(new URL("content/guides", root)).filter((file) => file !== "index.ts").map((file) => file.replace(/\.ts$/, ""));
  assert.deepEqual(guides.map((guide) => guide.slug).sort(), files.sort());
});

for (const guide of guides) {
  test(`${guide.slug}: every section id is there once and fits into an address`, () => {
    const ids = allSections(guide.sections).map((section) => section.id);
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
    assert.deepEqual(ids.filter((id) => !/^[a-z][a-z-]*$/.test(id)), []);
  });

  test(`${guide.slug}: every picture is there in light and dark, in the shape that the guide gives, with a text`, async () => {
    for (const picture of allSections(guide.sections).flatMap((section) => section.pictures ?? [])) {
      assert.ok(picture.alt.length > 10, picture.file);
      for (const theme of ["light", "dark"]) {
        const file = new URL(`public${pictureFile(picture, theme)}`, root);
        assert.ok(existsSync(file), file.pathname);
        const { width, height } = await sharp(fileURLToPath(file)).metadata();
        assert.ok(Math.abs((height * picture.width) / width - picture.height) <= 1, `${file.pathname}: ${width} x ${height}`);
      }
    }
  });

  test(`${guide.slug}: no address, no link to a repository, nothing that signs in`, () => {
    // this repository is public; names of people and the place of the locker are for the reviewer to see
    const secret = /github|SNU-SSC-Lab|[\w.-]+@[\w-]+\.\w+|\b\d{1,3}(?:\.\d{1,3}){3}\b|\.ts\.net|ssh |비밀번호|암호|사물함/i;
    assert.equal(JSON.stringify(guide).match(secret)?.[0], undefined);
  });

  test(`${guide.slug}: no command has a date that will be past`, () => {
    assert.equal(JSON.stringify(guide).match(/"code":"(?:[^"\\]|\\.)*\d-\d\d \d\d:\d\d/)?.[0], undefined);
  });
}

const tcadClone = process.env.SSC_TCAD_CLONE?.trim();
test("the tables of the TCAD guide are those of its source, docs/guide/README.md of ssc-tcad", { skip: !tcadClone && "SSC_TCAD_CLONE not set" }, () => {
  const lines = readFileSync(join(tcadClone, "docs/guide/README.md"), "utf8").split(/\r?\n/);
  const isRule = (line) => /^\| ---/.test(line ?? "");
  const source = lines.filter((line, i) => line.startsWith("|") && !isRule(line) && !isRule(lines[i + 1]))
    .map((line) => line.replace(/\*\*|`/g, "").slice(2, -2).split(" | "));
  const plain = (text) => typeof text === "string" ? text : text.map((part) => typeof part === "string" ? part : part.code ?? part.strong).join("");
  const tcad = guides.find((one) => one.slug === "tcad");
  assert.deepEqual(allSections(tcad.sections).flatMap((section) => section.table?.rows ?? []).map((row) => row.map(plain)), source);
});

test("every help icon has its texts and leads to a section that exists", () => {
  for (const locale of ["ko", "en"]) assert.deepEqual(Object.keys(reserveCopy[locale].help.topics).sort(), Object.keys(helpSection).sort());
  for (const [topic, target] of Object.entries(helpSection)) {
    const [slug, id] = target.split("#");
    const guide = guides.find((one) => one.slug === slug);
    assert.ok(guide, `${topic}: no guide ${slug}`);
    assert.ok(allSections(guide.sections).some((section) => section.id === id), `${topic}: no section ${id} in ${slug}`);
  }
});

test("the TCAD guide tells the rules that the PC keeps since 2026-12-30, without a notice that it does not", () => {
  const tcad = guides.find((one) => one.slug === "tcad");
  assert.ok(tcad);
  assert.equal(tcad.notice, undefined);
  const rules = tcad.sections.find((s) => s.id === "rules");
  const changeRow = rules?.table?.rows.find(([name]) => name === "바꾸기");
  assert.ok(changeRow && typeof changeRow[1] === "string" && changeRow[1].includes("늘리는 것은 그 시간에 자리와 메모리가 남아 있을 때만"));
});
