import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { STROKES, VIAS } from "../lib/ssc-letters.mjs";

// Draw the browser and home-screen icons from the uniform's SSC lettering. A home screen has room for the lettering
// itself. A tab gives it 16 px, where its lines would be thinner than half a pixel: there the same letters are
// narrower and heavier, and the end of the C still runs out to its ring.
// Colours are the --icon-* tokens of app/design-system.css. Run after changing them:
//   node scripts/generate-icons.mjs
const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

const css = (await readFile(at("app/design-system.css"), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
const LIGHT = String.raw`:root`, DARK = String.raw`:root\[data-theme="dark"\]`;
const tokens = (selector) => Object.fromEntries([...css.matchAll(new RegExp(`^${selector}\\s*\\{([^}]*)\\}`, "gm"))]
  .flatMap(([, block]) => [...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)]).map(([, name, value]) => [name, value.trim()]));
const light = tokens(LIGHT), dark = { ...light, ...tokens(DARK) };
function colour(theme, name) {
  const value = theme[name], other = /^var\((--[\w-]+)\)$/.exec(value ?? "");
  if (other) return colour(theme, other[1]);
  if (!/^#[0-9a-f]{6}$/i.test(value ?? "")) throw new Error(`${name} in app/design-system.css must end at a #rrggbb colour`);
  return value;
}
const ink = colour(light, "--icon-ink"), inkOnDark = colour(dark, "--icon-ink"), paper = colour(light, "--icon-paper");
if (ink === inkOnDark) throw new Error("--icon-ink is the same on light and dark: the letters would vanish in a dark tab");

const LETTERS = `<path d="M7 8.5H4.6A2.3 2.3 0 0 0 2.3 10.8V13.7A2.3 2.3 0 0 0 4.6 16H4.7A2.3 2.3 0 0 1 7 18.3V21.2A2.3 2.3 0 0 1 4.7 23.5H2.3"/>
    <path d="M15.5 8.5H13.1A2.3 2.3 0 0 0 10.8 10.8V13.7A2.3 2.3 0 0 0 13.1 16H13.2A2.3 2.3 0 0 1 15.5 18.3V21.2A2.3 2.3 0 0 1 13.2 23.5H10.8"/>
    <path d="M24 8.5H21.6A2.3 2.3 0 0 0 19.3 10.8V21.2A2.3 2.3 0 0 0 21.6 23.5H24.6"/>
    <circle cx="27.4" cy="8.5" r="2.5" stroke-width="1.9"/>`;
const svg = (style) => `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
  <title>SSC</title>
  <style>${style}</style>
  <g fill="none" stroke-width="2.6" stroke-linecap="round">
    ${LETTERS}
  </g>
</svg>
`;
const png = (source, size) => sharp(Buffer.from(source), { density: 72 * size / 32 }).resize(size, size).png().toBuffer();
const plain = svg(`g{stroke:${ink}}`);

// The browsers take this one. It follows the browser's own light or dark look, not the site's switch.
await writeFile(at("app/icon.svg"), svg(`g{stroke:${ink}}@media (prefers-color-scheme:dark){g{stroke:${inkOnDark}}}`));

// ICO container with standard PNG frames, for programs that ask for /favicon.ico only.
const sizes = [16, 32, 48];
const frames = await Promise.all(sizes.map((size) => png(plain, size)));
const directory = Buffer.alloc(6 + 16 * sizes.length);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(sizes.length, 4);
let offset = directory.length;
frames.forEach((frame, index) => {
  const entry = 6 + index * 16;
  directory[entry] = directory[entry + 1] = sizes[index];
  directory.writeUInt16LE(1, entry + 4);
  directory.writeUInt16LE(32, entry + 6);
  directory.writeUInt32LE(frame.length, entry + 8);
  directory.writeUInt32LE(offset, entry + 12);
  offset += frame.length;
});
await writeFile(at("app/favicon.ico"), Buffer.concat([directory, ...frames]));

// A home screen paints what is transparent black, so this one has paper behind it.
const side = 460, home = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="${186 - side / 2} ${50 - side / 2} ${side} ${side}">
  <rect x="${186 - side / 2}" y="${50 - side / 2}" width="${side}" height="${side}" fill="${paper}"/>
  <g fill="none" stroke="${ink}" stroke-width="9" stroke-linecap="round">
    ${STROKES.map((d) => `<path d="${d}"/>`).join("")}${VIAS.map(({ cx, cy }) => `<circle cx="${cx}" cy="${cy}" r="7" stroke-width="5"/>`).join("")}
  </g>
</svg>`;
await writeFile(at("app/apple-icon.png"), await png(home, 180));
await writeFile(at("public/images/brand/ssc-icon.svg"), plain);
console.log("Drew app/icon.svg, app/favicon.ico (16, 32, 48), app/apple-icon.png (180) and public/images/brand/ssc-icon.svg.");
