import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

// Draw the browser and home-screen icons: the uniform's SSC lettering (components/brand/ssc-wordmark.tsx) in a square.
// Three letters cannot simply be made smaller, so each size range has its own cut. Chrome takes the 32 px icon for a
// tab and halves it on ordinary screens, so that cut has thick strokes: thinner ones turn grey in the half.
// Colours and corners are the --icon-* tokens of app/design-system.css. Run after changing them:
//   node scripts/generate-icons.mjs
const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

const css = (await readFile(at("app/design-system.css"), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
const light = Object.fromEntries([...css.matchAll(/^:root\s*\{([^}]*)\}/gm)]
  .flatMap(([, block]) => [...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)]).map(([, name, value]) => [name, value.trim()]));
function token(name) {
  const value = light[name];
  if (!value) throw new Error(`app/design-system.css has no ${name}`);
  const other = /^var\((--[\w-]+)\)$/.exec(value);
  return other ? token(other[1]) : value;
}
const [background, ink] = ["--icon-bg", "--icon-ink"].map(token);
if (![background, ink].every((colour) => /^#[0-9a-f]{6}$/i.test(colour))) throw new Error("--icon-bg and --icon-ink must end at a #rrggbb colour");
const corner = Number(/^(\d+(?:\.\d+)?)%$/.exec(token("--icon-corner"))?.[1] ?? NaN) / 100;
if (!(corner <= .5)) throw new Error("--icon-corner must be a share of the icon's side, 0% to 50%");

// Centre lines of the strokes: left, right, top, middle, bottom; `bend` rounds the turns, `end` stops at a ring.
const S = (l, r, t, m, b, bend, end = l) => `M${r} ${t}H${l + bend}A${bend} ${bend} 0 0 0 ${l} ${t + bend}V${m - bend}A${bend} ${bend} 0 0 0 ${l + bend} ${m}` +
  `H${r - bend}A${bend} ${bend} 0 0 1 ${r} ${m + bend}V${b - bend}A${bend} ${bend} 0 0 1 ${r - bend} ${b}H${end}`;
const C = (l, r, t, b, bend, end) => `M${end} ${t}H${l + bend}A${bend} ${bend} 0 0 0 ${l} ${t + bend}V${b - bend}A${bend} ${bend} 0 0 0 ${l + bend} ${b}H${r}`;
// The uniform has a ring at the first S's tail and at the end of the C. Below 48 px only the C's fits.
// rings: x, y, radius, stroke
const CUTS = {
  16: { stroke: 1, cap: "butt", paths: ["M5 3.5H1.5V7.5H4.5V11.5H1", "M10 3.5H6.5V7.5H9.5V11.5H6", "M12 3.5H11.5V11.5H15", "M12.5 2.5H14.5V4.5H12.5Z"], rings: [] },
  32: { stroke: 3, cap: "square", paths: [S(3.5, 8.5, 8.5, 16.5, 24.5, 2), S(13.5, 18.5, 8.5, 16.5, 24.5, 2), C(23.5, 28.5, 8.5, 24.5, 2, 24)], rings: [[27.4, 7, 2.6, 2]] },
  48: { stroke: 3, cap: "round", paths: [S(8.5, 16.5, 15.5, 24.5, 33.5, 4.5, 10.5), S(21.5, 29.5, 15.5, 24.5, 33.5, 4.5), C(34.5, 42.5, 15.5, 33.5, 4.5, 38)], rings: [[7.5, 33.5, 2.6, 2], [41, 15.5, 2.6, 2]] },
  96: { stroke: 5.6, cap: "round", paths: [S(17, 33, 30, 48, 66, 9, 20.6), S(42, 58, 30, 48, 66, 9), C(67, 83, 30, 66, 9, 74)], rings: [[14.6, 66, 5, 3.6], [80, 30, 5, 3.6]] },
};
function svg(side, radius = side * corner) {
  const { stroke, cap, paths, rings } = CUTS[side];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}">
  <title>SSC</title>
  <rect width="${side}" height="${side}" rx="${radius}" fill="${background}"/>
  <g fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linecap="${cap}">
${[...paths.map((d) => `    <path d="${d}"/>`), ...rings.map(([x, y, r, width]) => `    <circle cx="${x}" cy="${y}" r="${r}" stroke-width="${width}"/>`)].join("\n")}
  </g>
</svg>
`;
}
const png = (cut, size, radius) => sharp(Buffer.from(svg(cut, radius)), { density: 72 * size / cut }).resize(size, size).png().toBuffer();

// ICO container with standard PNG frames, for programs that ask for /favicon.ico only.
const sizes = [16, 32, 48];
const frames = await Promise.all(sizes.map((size) => png(size, size)));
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
await writeFile(at("app/icon1.png"), frames[0]);
await writeFile(at("app/icon2.png"), frames[1]);
await writeFile(at("app/icon3.png"), frames[2]);
await writeFile(at("app/icon4.png"), await png(96, 192));
await writeFile(at("app/apple-icon.png"), await png(96, 180, 0)); // iOS rounds the corners itself
await writeFile(at("public/images/brand/ssc-icon.svg"), svg(96));
console.log("Drew app/favicon.ico (16, 32, 48), app/icon1.png to icon4.png (16, 32, 48, 192), app/apple-icon.png (180) and public/images/brand/ssc-icon.svg.");
