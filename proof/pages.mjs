// node proof/pages.mjs <address> <file>: what a visitor gets from every page, without build-made names
import { writeFileSync } from "node:fs";
const [base, file] = process.argv.slice(2);
const map = await (await fetch(`${base}/sitemap.xml`)).text();
const listed = [...map.matchAll(/<loc>https:\/\/www\.snussc\.com([^<]*)<\/loc>/g)].map((m) => m[1]);
const more = ["/", "/robots.txt", "/sitemap.xml", "/schedule.ics", "/ko/nope", "/ko/projects", "/en/projects", "/ko/server", "/en/server",
  "/ko/server?login=failed", "/ko/server?login=expired", "/en/server?login=not_registered", "/ko/server?login=constructor",
  "/ko/server/guides/tcad", "/en/server/guides/tcad", "/ko/server/guides/nope", "/ko/server/admin", "/ko/server/control", "/ko/server/equipment",
  "/ko/server/records", "/ko/server/records/00000000-0000-0000-0000-000000000000", "/ko/server/reserve", "/api/control",
  "/api/equipment/locker/00000000-0000-0000-0000-000000000000", "/api/auth/google/login?locale=en", "/api/auth/google/callback?state=x&code=y",
  "/icon.svg", "/favicon.ico", "/apple-icon.png", "/images/activities/jeju-technical-workshop.jpg",
  "/_next/image?url=%2Fimages%2Factivities%2Fjeju-technical-workshop.jpg&w=1080&q=75", "/_next/image?url=https%3A%2F%2Fexample.com%2Fa.jpg&w=1080&q=75"];
const plain = (html) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<link\b[^>]*>/g, "")
  .replace(/\sclass="[^"]*"/g, "").replace(/\/_next\/static\/[^"')\s]+/g, "/_next/static/…").replace(/([?&])dpl=[^"&]*/g, "").replace(/>\s*</g, ">\n<");
const out = [];
for (const path of [...listed, ...more]) {
  const r = await fetch(base + path, { redirect: "manual", headers: { "accept-language": "ko" } });
  const type = r.headers.get("content-type") ?? "-";
  const where = (r.headers.get("location") ?? "-").replace(base, "").replace(/(state|nonce|code_challenge)=[^&]+/g, "$1=…");
  out.push(`##### ${path}\n${r.status} | ${type} | cache ${r.headers.get("cache-control") ?? "-"} | to ${where}`);
  const body = /html|text|xml|json/.test(type) ? await r.text() : `${(await r.arrayBuffer()).byteLength > 0 ? "some" : "no"} bytes`;
  out.push(plain(body));
}
writeFileSync(file, out.join("\n") + "\n");
console.log(base, listed.length + more.length, "addresses,", out.join("\n").length, "characters");
