// Pure helpers of the Paper screens. Who sees and changes what is decided by ssc-db alone (SPEC-0007).

import { readRecordId } from "./records-model.mjs";
import { dateToKst } from "./reserve-model.mjs";

/** @typedef {import("./server/papers-db").Paper} Paper */
/** @typedef {import("./server/papers-db").PaperFields} PaperFields */
/** @typedef {import("./site-data").Locale} Locale */

/** @type {readonly import("./server/papers-db").PaperKind[]} */
export const PAPER_KINDS = ["paper", "poster", "report"];
/** What the member of a paper can choose. The fourth state, taken_down, is the operators'. */
export const PAPER_STATES = ["draft", "members", "public"];
export const PAPER_SLOTS = ["pdf", "page", "thumbnail"];
/** The largest file of each place (ssc._paper_slot). The database refuses more; the form says so before it is sent. */
export const MOST_BYTES = { pdf: 20 * 2 ** 20, page: 5 * 2 ** 20, thumbnail: 2 ** 20 };
/** A part of a file (ssc._part_bytes). Vercel takes 4.5 MB in one request. */
export const PART_BYTES = 2 * 2 ** 20;

/** The database, or the gate in front of it, does not know the functions yet: the site was deployed first. */
export const isNotThere = (code) => code === "PGRST202" || code === "404";

export const isSha256 = (raw) => typeof raw === "string" && /^[0-9a-f]{64}$/.test(raw);
const isUuid = (raw) => typeof raw === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(raw);

// ---------------------------------------------------------------- the list and its address

const first = (value) => (Array.isArray(value) ? value[0] : value) ?? "";

/**
 * @param {Record<string, string | string[] | undefined>} params
 * @returns {{ kind: import("./server/papers-db").PaperKind | null, page: number }}
 */
export function readPapersQuery(params) {
  const kind = first(params.kind), page = first(params.page);
  return { kind: PAPER_KINDS.find((known) => known === kind) ?? null, page: /^[1-9]\d{0,4}$/.test(page) ? Number(page) : 1 };
}

/** @param {string} locale @param {{ kind?: string | null, page?: number }} query */
export function papersHref(locale, { kind = null, page = 1 }) {
  const params = new URLSearchParams();
  if (kind) params.set("kind", kind);
  if (page > 1) params.set("page", String(page));
  return `/${locale}/papers${params.size ? `?${params}` : ""}`;
}

// ---------------------------------------------------------------- one paper

/** Only the title and the places have an English side. @param {Paper} paper @param {Locale} locale */
export const titleOf = (paper, locale) => (locale === "en" && paper.title_en) || paper.title || paper.title_en;
/** @param {Paper} paper @param {Locale} locale */
export const venuesOf = (paper, locale) => (locale === "en" && paper.venues_en.length ? paper.venues_en : paper.venues);
export const dotted = (day) => day?.replaceAll("-", ".") ?? "";
/** The day and the time in Korea of an instant. @param {string} at */
export function timeOf(at) {
  const { day, time } = dateToKst(new Date(at));
  return `${dotted(day)} ${time}`;
}

/** The address of a file on this site, or null while it cannot be opened. @param {{ sha256: string, ready: boolean } | null} file */
export const fileHref = (file) => (file?.ready ? `/file/${file.sha256}` : null);
/** The small picture of a list. Without one the top of the large picture stands in for it. @param {Paper} paper */
export const thumbOf = ({ files }) => fileHref(files.thumbnail) ?? fileHref(files.page);

/**
 * A paper as somebody without a session may have it. The database leaves the same things out; this is the site's own word
 * that nothing of the members reaches a page for everybody.
 * @param {Paper} paper
 * @returns {Paper | null}
 */
export function forVisitor(paper) {
  if (paper.state !== "public") return null;
  return { ...paper, mine: false, owner_name: null, comment_count: null, missing: null, taken_down_reason: null };
}

// ---------------------------------------------------------------- the form

/**
 * What the form holds: every field as text, and the places one in a line.
 * @param {Paper | null} paper
 */
export function draftOf(paper) {
  return {
    kind: paper?.kind ?? "paper", title: paper?.title ?? "", title_en: paper?.title_en ?? "", authors: paper?.authors ?? "",
    venues: (paper?.venues ?? []).join("\n"), venues_en: (paper?.venues_en ?? []).join("\n"),
    happened_on: paper?.happened_on ?? "", background: paper?.background ?? "",
    facts: (paper?.facts ?? []).map(({ label, value }) => ({ label, value })), project: paper?.project ?? "",
  };
}

const linesOf = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean);

/** @param {ReturnType<typeof draftOf>} draft @returns {PaperFields} */
export function fieldsOf(draft) {
  return {
    ...draft, venues: linesOf(draft.venues), venues_en: linesOf(draft.venues_en),
    facts: draft.facts.filter(({ label, value }) => label.trim() || value.trim()),
  };
}

// ---------------------------------------------------------------- what a browser asks the site to do

const text = (value) => (typeof value === "string" ? value : "");
const list = (value) => (Array.isArray(value) ? value : []);

/** The ten fields that ssc-db expects, and nothing else that came along. @returns {PaperFields} */
function readFields(raw) {
  const from = raw && typeof raw === "object" ? raw : {};
  return {
    kind: text(from.kind), title: text(from.title), title_en: text(from.title_en), authors: text(from.authors),
    venues: list(from.venues).map(text), venues_en: list(from.venues_en).map(text), happened_on: text(from.happened_on),
    background: text(from.background), facts: list(from.facts).map((fact) => ({ label: text(fact?.label), value: text(fact?.value) })),
    project: text(from.project),
  };
}

/**
 * The function of the database for a request and its arguments, or null if the request has no such shape. What is in the
 * fields is judged by the database.
 * @param {unknown} raw a PaperRequest, if the browser is honest
 * @returns {[name: string, args: Record<string, unknown>] | null}
 */
export function readPaperRequest(raw) {
  const asked = raw && typeof raw === "object" ? /** @type {Record<string, any>} */ (raw) : {};
  const p_paper = readRecordId(String(asked.paper ?? ""));
  switch (asked.do) {
    case "create": return isUuid(asked.request) ? ["web_paper_create", { p_request: asked.request, p_fields: readFields(asked.fields) }] : null;
    case "update": return p_paper && ["web_paper_update", { p_paper, p_fields: readFields(asked.fields) }];
    case "state": return p_paper && PAPER_STATES.includes(asked.state) ? ["web_paper_set_state", { p_paper, p_state: asked.state }] : null;
    case "delete": return p_paper && ["web_paper_delete", { p_paper }];
    case "upload": return p_paper && PAPER_SLOTS.includes(asked.slot) && isSha256(asked.sha256) && Number.isSafeInteger(asked.bytes) && asked.bytes > 0
      ? ["web_paper_upload", { p_paper, p_slot: asked.slot, p_name: text(asked.name), p_sha256: asked.sha256, p_bytes: asked.bytes }] : null;
    case "comment": return p_paper && isUuid(asked.id) && text(asked.text).trim() && (asked.parent === null || isUuid(asked.parent))
      ? ["web_paper_comment", { p_paper, p_id: asked.id, p_text: asked.text, p_parent: asked.parent }] : null;
    case "uncomment": return isUuid(asked.id) ? ["web_paper_comment_delete", { p_id: asked.id }] : null;
    case "read": return asked.id === null || isUuid(asked.id) ? ["web_paper_comments_read", { p_id: asked.id }] : null;
    case "take_down": return p_paper && typeof asked.down === "boolean" ? ["op_paper_take_down", { p_paper, p_down: asked.down, p_reason: text(asked.reason) }] : null;
    default: return null;
  }
}

/** Where a part of a file goes, from the address of the upload, or null. @param {URLSearchParams} params */
export function readPartAddress(params) {
  const p_paper = readRecordId(params.get("paper")), p_slot = params.get("slot"), p_sha256 = params.get("sha256"), part = params.get("part") ?? "";
  return p_paper && PAPER_SLOTS.includes(p_slot) && isSha256(p_sha256) && /^[1-9]\d?$/.test(part) ? { p_paper, p_slot, p_sha256, p_part: Number(part) } : null;
}

// ---------------------------------------------------------------- the pictures made in the browser

/** The size of the large picture: sharp enough to read a poster, and small enough for 5 MiB. */
export function pageSize(width, height) {
  const scale = Math.min(1, 2000 / width, 6000 / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The part of a picture that the small one shows: 3:2, from the top, where a poster has its title. */
export function thumbCut(width, height) {
  const isWide = width / height > 1.5;
  const cut = isWide ? { width: height * 1.5, height } : { width, height: width / 1.5 };
  const size = Math.min(720, Math.round(cut.width));
  return { x: (width - cut.width) / 2, y: 0, ...cut, to: { width: size, height: Math.round(size / 1.5) } };
}

/** The name under which a picture is kept. */
export function webpName(name) {
  const base = name.replace(/\p{Cc}/gu, "").replace(/\.[a-z]\w{1,4}$/i, "").trim().slice(0, 190);
  return `${base || "page"}.webp`;
}
