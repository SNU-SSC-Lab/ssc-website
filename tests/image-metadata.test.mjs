import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

// Everyone can download what lies in public/. A phone writes the place, the time and its model into a photo, in one
// of these blocks. Their names are searched in the whole file, because a phone photo can hide a second picture.
const BLOCKS = ["Exif\0\0", "EXIF", "eXIf", "http://ns.adobe.com/xap/", "<x:xmpmeta", "Raw profile type", "Photoshop 3.0\0"];
const blocksIn = (bytes) => BLOCKS.filter((name) => bytes.includes(name, 0, "latin1"));

const root = new URL("../", import.meta.url);
const images = ["app", "public"].flatMap((folder) => readdirSync(new URL(folder, root), { recursive: true })
  .map((name) => `${folder}/${name.replaceAll("\\", "/")}`))
  .filter((path) => /\.(jpe?g|png|webp|gif|avif|heic|tiff?|ico|svg)$/i.test(path));

test("no published image tells where, when or with what it was taken", () => {
  assert.ok(images.length > 0);
  const telling = images.map((path) => [path, blocksIn(readFileSync(new URL(encodeURI(path), root)))])
    .filter(([, blocks]) => blocks.length > 0);
  assert.deepEqual(telling, [], "save these images again without metadata");
});

test("a photo that carries metadata is found", () => {
  const jpeg = Buffer.from("\xff\xd8\xff\xe1\x00\x10Exif\0\0MM\x00\x2a\xff\xd9", "latin1");
  const webp = Buffer.from("RIFF\x20\0\0\0WEBPVP8X\x0a\0\0\0\x08\0\0\0\0\0\0\0\0\0EXIF\x04\0\0\0MM\x00\x2a", "latin1");
  assert.deepEqual([jpeg, webp].map((bytes) => blocksIn(bytes).length), [1, 1]);
});
