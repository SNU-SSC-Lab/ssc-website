// The addresses of the files of a record. A browser gets a file from the nginx in front of ssc-db, never through this
// site. The rule is ssc-db's SPEC/0004-records.md. Whoever has an address can open the file until it runs out, so
// only a file that web_record gives with can_open gets one.
// Kept free of `server-only` for `node --test`. Only server code may import it: it reads the key.

import { createHash } from "node:crypto";

export const LIFETIME_S = 3600;                                                  // the longest that the specification allows

/** The outer address of the files and the key that signs them, or null when either is missing or wrong. */
export function readFilesConfig(env = process.env, logger = console) {
  const key = env.SSC_DB_FILES_KEY?.trim() ?? "";
  const address = env.SSC_DB_FILES_URL?.trim() ?? "";
  const url = URL.canParse(address) ? new URL(address) : null;
  const local = url?.hostname === "localhost" || url?.hostname === "127.0.0.1";
  if (url && url.pathname === "/" && (url.protocol === "https:" || (local && url.protocol === "http:")) && /^[0-9a-f]{64}$/.test(key)) {
    return { origin: url.origin, key };
  }
  logger.error("[records] no file can be opened: SSC_DB_FILES_URL or SSC_DB_FILES_KEY is missing or malformed");
  return null;
}

/** UTF-8 as %XX for all but A-Z a-z 0-9 - . _ ~. encodeURIComponent leaves five more letters alone. */
function quote(text) {
  return encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** `expires` counts seconds since 1970. */
export function signedFileUrl({ origin, key }, { sha256, name, media_type }, expires) {
  const path = `/files/${sha256}`;
  const quoted = quote(name);
  const signature = createHash("md5").update(`${key} ${expires} ${path} ${media_type} ${quoted} ${key}`).digest("base64url");
  return `${origin}${path}?name=${quoted}&type=${media_type}&expires=${expires}&signature=${signature}`;
}

// nginx shows these two and lets a browser only save the rest.
const SHOWN = new Map([["application/pdf", "open"], ["image/webp", "photo"]]);

function stateOf(file, config) {
  if (file.problem) return file.problem;
  // of an image web_record gives the smaller WebP, or the image itself if it has none
  if (!file.can_open) return /^image\/(?!webp)/.test(file.media_type) ? "no_view" : "not_ready";
  if (!config) return "no_address";
  return SHOWN.get(file.media_type) ?? "save";
}

function savedName(file) {
  const name = file.name || "file";
  return file.media_type === "image/webp" ? `${name.replace(/\.[a-z]\w{1,4}$/i, "")}.webp` : name;
}

/**
 * What the screen needs of each file: `state` says what a member can do with it, and `href` is null if nothing.
 * @param {import("./records-db").RecordFile[]} files
 * @param {{ origin: string, key: string } | null} config
 * @returns {import("./records-db").FileView[]}
 */
export function fileViews(files, config, now = Date.now()) {
  const expires = Math.floor(now / 1000) + LIFETIME_S;
  return files.map((file) => {
    const state = stateOf(file, config);
    const opens = state === "open" || state === "photo" || state === "save";
    return {
      name: file.name, caption: file.caption, sha256: file.sha256, bytes: file.bytes, state,
      href: opens ? signedFileUrl(config, { ...file, name: savedName(file) }, expires) : null,
    };
  });
}
