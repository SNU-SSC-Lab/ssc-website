// The addresses that lib/server/file-link.mjs signs, against the real nginx settings of ssc-db. Needs Docker and a clone
// of ssc-db, and starts a container of its own:
//   SSC_DB_CLONE=/path/to/ssc-db node --test tests/file-link-nginx.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileViews } from "../lib/server/file-link.mjs";

const clone = process.env.SSC_DB_CLONE?.trim();
const IMAGE = "nginx:1.28-alpine";
const KEY = randomBytes(32).toString("hex");
const NAME = "3주차 발표 (1) \"초안\"; it's *끝*!.pdf";
const sha = (content) => createHash("sha256").update(content).digest("hex");

describe("nginx of ssc-db", { skip: !clone && "SSC_DB_CLONE not set" }, () => {
  const box = `ssc-web-file-link-${process.pid}`;
  const docker = (args, input) => execFileSync("docker", args, { input, encoding: "utf8", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
  const put = (path, content) => docker(["exec", "-i", box, "sh", "-c", `mkdir -p "$(dirname ${path})" && cat > ${path}`], content);
  const files = {
    "application/pdf": "%PDF-1.4 slides", "image/webp": "RIFF a small view", "image/svg+xml": "<svg onload='alert(1)'/>", "text/html": "<script>alert(1)</script>",
  };
  let origin;

  const address = (media_type, now = Date.now()) => fileViews(
    [{ name: NAME, caption: null, problem: null, sha256: sha(files[media_type]), bytes: 1, media_type, can_open: true }], { origin, key: KEY }, now)[0].href;

  before(async () => {
    docker(["run", "-d", "--name", box, "-p", "127.0.0.1::8080", IMAGE]);
    // the machine listens to itself only; here the port has to leave the container
    const site = readFileSync(join(clone, "deploy/nginx-ssc-db.conf"), "utf8").replace("listen 127.0.0.1:8080;", "listen 8080;");
    docker(["exec", box, "sh", "-c", "rm -f /etc/nginx/conf.d/*"]);
    put("/etc/nginx/nginx.conf", readFileSync(join(clone, "deploy/nginx.conf"), "utf8"));
    put("/etc/nginx/conf.d/ssc-db.conf", site);
    put("/etc/ssc-db/nginx-site-key.map", "");
    put("/etc/ssc-db/nginx-files-key.map", `default "${KEY}";\n`);
    for (const content of Object.values(files)) put(`/srv/ssc/files/${sha(content).slice(0, 2)}/${sha(content)}`, content);
    docker(["exec", box, "nginx", "-s", "reload"]);
    origin = `http://${docker(["port", box, "8080/tcp"]).split("\n")[0].trim()}`;
    for (let tries = 0; ; tries++) {
      const status = await fetch(`${origin}/files/`).then((answer) => answer.status, () => 0);
      if (status === 404) break;
      if (tries === 50) throw new Error(`nginx is not ready: ${status} ${docker(["logs", box])}`);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  });
  after(() => { docker(["rm", "-f", "-v", box]); });

  test("gives the file under its own name, and shows only a PDF and a photo", async () => {
    for (const [media_type, content] of Object.entries(files)) {
      const answer = await fetch(address(media_type));
      assert.equal(answer.status, 200, media_type);
      assert.equal(await answer.text(), content);
      const shown = media_type === "application/pdf" || media_type === "image/webp";
      const [disposition, name] = answer.headers.get("content-disposition").split("; filename*=UTF-8''");
      assert.deepEqual([disposition, answer.headers.get("content-type")], shown ? ["inline", media_type] : ["attachment", "application/octet-stream"]);
      assert.equal(decodeURIComponent(name), media_type === "image/webp" ? NAME.replace(".pdf", ".webp") : NAME);
    }
  });

  test("refuses an address after its hour, and one that was changed", async () => {
    const status = async (url) => (await fetch(url)).status;
    assert.equal(await status(address("application/pdf", Date.now() - 3_610_000)), 410);
    const good = address("text/html");
    for (const [from, to] of [["type=text/html", "type=application/pdf"], ["name=3", "name=4"], [sha(files["text/html"]), sha(files["application/pdf"])], [/expires=\d+/, "expires=4000000000"]]) {
      assert.equal(await status(good.replace(from, to)), 403, String(from));
    }
  });
});
