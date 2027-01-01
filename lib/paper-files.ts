// What the browser does with the files of a paper before and while they go to ssc-db: it checks them, makes the pictures,
// and sends each in parts. Only client components use it.

import { MOST_BYTES, pageSize, thumbCut } from "@/lib/papers-model.mjs";
import { sendInParts } from "@/lib/paper-upload.mjs";
import type { PaperAnswer, PaperRequest, PaperSlot } from "@/lib/server/papers-db";

export type FileProblem = "not_pdf" | "not_picture" | "no_webp";
export type Pictures = { page: Blob; thumbnail: Blob };

export async function isPdf(file: Blob) {
  return (await file.slice(0, 5).text()) === "%PDF-";
}

/** The part of the picture in a new size, as WebP. A canvas keeps nothing of the camera, and a clear ground becomes white. */
async function webp(picture: ImageBitmap, cut: { x: number; y: number; width: number; height: number }, to: { width: number; height: number }, most: number) {
  const canvas = Object.assign(document.createElement("canvas"), to);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "white";
  context.fillRect(0, 0, to.width, to.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, cut.x, cut.y, cut.width, cut.height, 0, 0, to.width, to.height);
  for (const quality of [0.92, 0.8, 0.6, 0.4]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
    if (blob?.type !== "image/webp") return null;                          // a browser without WebP gives a PNG instead
    if (blob.size <= most) return blob;
  }
  return null;
}

/** The large picture of a paper and the small one of the lists, both from the picture that the member picked. */
export async function makePictures(file: Blob): Promise<Pictures | { problem: FileProblem }> {
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return { problem: "not_picture" };
  const { width, height } = picture, cut = thumbCut(width, height);
  const page = await webp(picture, { x: 0, y: 0, width, height }, pageSize(width, height), MOST_BYTES.page);
  const thumbnail = await webp(picture, cut, cut.to, MOST_BYTES.thumbnail);
  picture.close();
  return page && thumbnail ? { page, thumbnail } : { problem: "no_webp" };
}

async function sha256Of(blob: Blob) {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export type OutgoingFile = { slot: PaperSlot; name: string; blob: Blob };

/** Sends a file into its place. After a break the same call goes on where it stopped. */
export async function sendFile(paper: number, { slot, name, blob }: OutgoingFile, ask: (request: PaperRequest) => Promise<PaperAnswer>, onProgress: (share: number) => void) {
  const sha256 = await sha256Of(blob);
  return sendInParts({
    onProgress,
    start: () => ask({ do: "upload", paper, slot, name, sha256, bytes: blob.size }),
    sendPart: async (part, partBytes) => {
      const address = new URLSearchParams({ paper: String(paper), slot, sha256, part: String(part) });
      try {
        const response = await fetch(`/api/papers/upload?${address}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: blob.slice((part - 1) * partBytes, part * partBytes) });
        return await response.json() as PaperAnswer;
      } catch {
        return { result: "unreachable" };
      }
    },
  });
}
