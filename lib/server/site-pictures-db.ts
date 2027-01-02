import "server-only";
import { unstable_cache } from "next/cache";
import { DbAuthError, DbUnavailableError, rpc } from "@/lib/server/db";
import { publicPictures, type SitePicture, type SitePictureName } from "@/lib/site-pictures";

// The site's photos of members and projects. They lie in ssc-db (deploy/papers.sh picture), never in this public repository.

type Row = { name: string; alt_ko: string; alt_en: string; width: number; height: number; sha256: string; ready: boolean };

// While the database is away, the pages that are made anew keep the last answer.
const stored = unstable_cache(async () => {
  const { pictures } = await rpc<{ result: "ok"; pictures: Row[] }>("web_site_pictures", {}, { client: null });
  return Object.fromEntries(pictures.filter(({ ready }) => ready).map(({ name, alt_ko, alt_en, width, height, sha256 }) =>
    [name, { src: `/file/${sha256}`, alt: { ko: alt_ko, en: alt_en }, width, height }]));
}, ["site-pictures"], { revalidate: 3600, tags: ["site-pictures"] });

/** The pictures by their names, for example "program-study". Only those of public/ when the database never answered or has none yet. */
export async function getSitePictures(): Promise<Partial<Record<SitePictureName, SitePicture>>> {
  try {
    return { ...publicPictures, ...await stored() };
  } catch (error) {
    if (error instanceof DbUnavailableError || error instanceof DbAuthError) return publicPictures;
    throw error;
  }
}
