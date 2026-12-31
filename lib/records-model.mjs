// Pure helpers of the records screen. Who sees what, and what a withdrawal takes along, is decided by ssc-db alone.

export const KINDS = ["session", "project", "progress", "notice", "solved", "photos", "archive", "chat", "document"];
const PAGE_SIZE = 30;                                                      // of ssc.web_records

// ---------------------------------------------------------------- the list and its address

/** @typedef {{ generation: number | null, kind: string | null, words: string, page: number }} ListQuery */

const first = (value) => (Array.isArray(value) ? value[0] : value) ?? "";

/**
 * What the address of the list asks for. generation is null for the present one.
 * @param {Record<string, string | string[] | undefined>} params
 * @returns {ListQuery}
 */
export function readQuery(params) {
  const generation = first(params.generation), kind = first(params.kind), page = first(params.page);
  return {
    generation: /^[1-9]\d?$/.test(generation) ? Number(generation) : null,
    kind: KINDS.includes(kind) ? kind : null,
    words: first(params.q).replace(/\p{Cc}/gu, "").trim().slice(0, 200),
    page: /^[1-9]\d{0,4}$/.test(page) ? Number(page) : 1,
  };
}

/** @param {string} locale @param {Partial<ListQuery>} query */
export function listHref(locale, { generation = null, kind = null, words = "", page = 1 }) {
  const params = new URLSearchParams();
  if (generation) params.set("generation", String(generation));
  if (kind) params.set("kind", kind);
  if (words) params.set("q", words);
  if (page > 1) params.set("page", String(page));
  return `/${locale}/server/records${params.size ? `?${params}` : ""}`;
}

export function pagesOf(total) {
  return Math.max(1, Math.ceil(total / PAGE_SIZE));
}

/**
 * Where the talks (records of the kind "chat") are for whoever looks at the list. "elsewhere": a member does not get them
 * here. "apart": an organizer gets them only by choosing their kind. "listed": among the others, as in a database before
 * that rule, which does not answer left_out.
 * @param {{ kinds: string[], teams: unknown, left_out?: string[] }} answer
 * @returns {"listed" | "apart" | "elsewhere"}
 */
export function talksIn({ kinds, teams, left_out = [] }) {
  const isOrganizer = teams !== null;
  if (!isOrganizer) return kinds.includes("chat") ? "listed" : "elsewhere";
  return left_out.includes("chat") ? "apart" : "listed";
}

/** The ID of a record from an address or a form, or null. */
export function readRecordId(raw) {
  return /^[1-9]\d{0,14}$/.test(raw ?? "") ? Number(raw) : null;
}

/** A calendar day as YYYY-MM-DD, or null. */
export function readDay(raw) {
  const day = String(raw ?? "");
  const date = new Date(`${day}T00:00:00Z`);
  return /^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day) ? day : null;
}

// ---------------------------------------------------------------- one record

/** A size as people say it: 850 KB, 4.2 MB. */
export function sizeText(bytes) {
  return bytes < 1e6 ? `${Math.ceil(bytes / 1e3)} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
}

// Only the ASCII letters of an address: in Korean the sentence goes on right behind it.
const LINK = /https?:\/\/[a-z\d][\w\-.~:/?#[\]@!$&'()*+,;=%]*/gi;

/** The link without the marks of the sentence behind it. A closing bracket belongs to it if it was opened in it. */
function trimmed(link) {
  const count = (letter) => link.split(letter).length;
  const unopened = { ")": count(")") - count("("), "]": count("]") - count("[") };
  for (let end = link.length; ; end--) {
    const last = link[end - 1];
    if (unopened[last] > 0) unopened[last]--;
    else if (!/[.,;:!?'*]/.test(last)) return link.slice(0, end);
  }
}

/**
 * A text in pieces. Only http and https addresses have an href, and the pieces together are the text itself.
 * @param {string} text
 * @returns {{ text: string, href: string | null }[]}
 */
export function textParts(text) {
  const parts = [];
  let from = 0;
  for (const { 0: found, index } of text.matchAll(LINK)) {
    const link = trimmed(found);
    if (index > from) parts.push({ text: text.slice(from, index), href: null });
    parts.push({ text: link, href: link });
    from = index + link.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), href: null });
  return parts;
}

/** A line as ssc-db knows it: its text without the spaces around it. */
export function bareLine(line) {
  return line.replace(/^[ \t\r]+|[ \t\r]+$/g, "");
}

/**
 * Each item with a key that says what it is, not where it stands. The page can get a new copy of the record while a
 * confirmation is open, and by its place the confirmation would then speak of another item.
 * @template T
 * @param {T[]} items
 * @param {(item: T) => string} name
 */
export function keyed(items, name) {
  const seen = new Map();
  return items.map((item) => {
    const n = (seen.get(name(item)) ?? 0) + 1;
    seen.set(name(item), n);
    return { item, key: `${n} ${name(item)}` };
  });
}

/** The lines of a body with their keys, and how many leave together with each. */
export function linesOf(body) {
  const lines = keyed(body.split("\n"), bareLine), same = new Map();
  for (const { item } of lines) same.set(bareLine(item), (same.get(bareLine(item)) ?? 0) + 1);
  return lines.map(({ item, key }) => ({ text: item, key, same: same.get(bareLine(item)) }));
}

/**
 * The fields as [name, text], without the empty ones.
 * @param {Record<string, unknown>} fields
 * @returns {[string, string][]}
 */
export function fieldRows(fields) {
  return Object.entries(fields)
    .map(([name, value]) => [name, Array.isArray(value) ? value.join(", ") : String(value ?? "")])
    .filter(([, text]) => text !== "");
}
