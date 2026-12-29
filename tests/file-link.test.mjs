// node --test tests/file-link.test.mjs
// The rule and the worked example are ssc-db's SPEC/0004-records.md.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fileViews, readFilesConfig, signedFileUrl } from "../lib/server/file-link.mjs";

const KEY = "0123456789abcdef".repeat(4);
const SLIDES = "b3cc0475bb78a5026098858e9889acf666d31062d513d303314eca31d36e72f2";
const config = { origin: "https://files.example.com", key: KEY };
const NOW = Date.UTC(2026, 11, 29);

/** A file as web_record gives it. */
const given = (changed) => ({
  name: "week3.pdf", caption: null, problem: null, sha256: SLIDES, bytes: 10, media_type: "application/pdf", can_open: true,
  ...changed,
});
const view = (changed, settings = config) => fileViews([given(changed)], settings, NOW)[0];

describe("a signed address", () => {
  test("is the example of the database's specification", () => {
    assert.equal(
      signedFileUrl(config, { sha256: SLIDES, name: "3주차 발표 (1).pdf", media_type: "application/pdf" }, 1800000000),
      `https://files.example.com/files/${SLIDES}?name=3%EC%A3%BC%EC%B0%A8%20%EB%B0%9C%ED%91%9C%20%281%29.pdf`
        + "&type=application/pdf&expires=1800000000&signature=3_E_I7qxDTrqTn2nN2WCpQ",
    );
  });

  test("writes the five letters that encodeURIComponent leaves alone, and no name reaches another field", () => {
    const url = signedFileUrl(config, { sha256: SLIDES, name: "it's (a) *b*!&type=text/html\r\n%", media_type: "application/pdf" }, 1);
    assert.match(url, /\?name=it%27s%20%28a%29%20%2Ab%2A%21%26type%3Dtext%2Fhtml%0D%0A%25&type=application\/pdf&expires=1&signature=/);
  });
});

describe("the files of a record", () => {
  test("an address lasts one hour", () => {
    assert.equal(new URL(view().href).searchParams.get("expires"), String(NOW / 1000 + 3600));
  });

  test("a PDF opens, a view is a photo, and everything else is only saved", () => {
    const states = ["application/pdf", "image/webp", "image/svg+xml", "text/html", "application/zip", "image/png", "video/mp4"]
      .map((media_type) => view({ media_type }).state);
    assert.deepEqual(states, ["open", "photo", "save", "save", "save", "save", "save"]);
  });

  test("a file that the database does not open has no address, whatever else is known of it", () => {
    for (const [media_type, state] of [["application/pdf", "not_ready"], ["image/webp", "not_ready"], ["image/jpeg", "no_view"], ["image/svg+xml", "no_view"]]) {
      const file = view({ media_type, can_open: false });
      assert.deepEqual([file.state, file.href], [state, null]);
    }
    for (const problem of ["too_big", "link_only", "unreadable"]) {
      const file = view({ problem, sha256: null, media_type: null, can_open: false });
      assert.deepEqual([file.state, file.href], [problem, null]);
    }
  });

  test("without the settings there is no address either", () => {
    assert.deepEqual([view({}, null).state, view({}, null).href], ["no_address", null]);
  });

  test("a view is saved under a name that says what it is", () => {
    const name = (changed) => new URL(view(changed).href).searchParams.get("name");
    assert.equal(name({ name: "party.jpg", media_type: "image/webp" }), "party.webp");
    assert.equal(name({ name: "행사 2026.11.20", media_type: "image/webp" }), "행사 2026.11.20.webp");
    assert.equal(name({ name: "week3.v2.pdf" }), "week3.v2.pdf");
    assert.equal(name({ name: "" }), "file");
  });
});

describe("the two settings", () => {
  const env = { SSC_DB_FILES_URL: "https://files.example.com/", SSC_DB_FILES_KEY: KEY };
  const errors = [];
  const read = (changed) => readFilesConfig({ ...env, ...changed }, { error: (text) => errors.push(text) });

  test("are read together", () => {
    assert.deepEqual(read(), config);
    assert.deepEqual(read({ SSC_DB_FILES_URL: "http://127.0.0.1:8080" }).origin, "http://127.0.0.1:8080");
  });

  test("a missing or a wrong one gives none, and the log does not show the key", () => {
    for (const changed of [
      { SSC_DB_FILES_KEY: "" }, { SSC_DB_FILES_URL: undefined }, { SSC_DB_FILES_KEY: `"${KEY}"` }, { SSC_DB_FILES_KEY: KEY.slice(1) },
      { SSC_DB_FILES_URL: "http://files.example.com" }, { SSC_DB_FILES_URL: "https://files.example.com/files" }, { SSC_DB_FILES_URL: "files" },
    ]) assert.equal(read(changed), null, JSON.stringify(changed));
    assert.ok(errors.length > 0);
    assert.equal(errors.join().includes(KEY.slice(1)), false);
  });
});
