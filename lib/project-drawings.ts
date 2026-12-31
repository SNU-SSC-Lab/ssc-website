import { readFileSync } from "node:fs";
import path from "node:path";
import type { Locale } from "@/lib/site-data";

/** A block diagram as SVG text: public/images/projects/<name>.svg, and <name>-en.svg made from it by
 *  scripts/translate-drawings.mjs. On the page itself, not in an <img>, so that its letters use the page's fonts. */
export function projectDrawing(name: string, locale: Locale): string {
  return readFileSync(path.join(process.cwd(), "public/images/projects", `${name}${locale === "en" ? "-en" : ""}.svg`), "utf8");
}
