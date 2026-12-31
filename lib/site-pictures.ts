import type { ProgramSlug } from "@/lib/program-data";
import type { Locale } from "@/lib/site-data";

/** The places on the public pages that show one picture, by a name that stays when the picture changes. */
export type SitePictureName = `program-${ProgramSlug}` | "project-ptile" | "project-process-device";
/** `position`: the part to keep when the place is wider than the picture (CSS object-position). */
export type SitePicture = { src: string; alt: Record<Locale, string>; position?: string };

// Only pictures that are in public/ already. Photos of members stay in the club's database and never come into this
// repository; until they are read from there a place without a picture shows a cut plate (components/site-picture.tsx).
const inPublic: Partial<Record<SitePictureName, SitePicture>> = {
  "program-chip-design": {
    src: "/images/projects/mychip-package.webp",
    alt: { ko: "SSC 로고가 새겨진 28핀 칩 패키지의 3D 그림", en: "3D picture of a 28-pin chip package with the SSC logo" },
  },
  "program-technical-workshop": {
    src: "/images/activities/jeju-technical-workshop.jpg",
    alt: { ko: "제주 기술 워크숍에 참여한 SSC 구성원", en: "SSC members at the Jeju Technical Workshop" },
  },
};

export function sitePicture(name: SitePictureName): SitePicture | undefined {
  return inPublic[name];
}
