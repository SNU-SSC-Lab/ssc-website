import Image from "next/image";
import type { SitePicture as Picture } from "@/lib/site-pictures";
import type { Locale } from "@/lib/site-data";
import styles from "./site-picture.module.css";

// A file of the club's database is a WebP of the right size already, and may not stay in a cache of its own.
/** A picture that fills the place its class gives it, in its own colours; without one, a navy plate with traces cut into it. */
export function SitePicture({ picture, locale, sizes, className }: { picture: Picture | undefined; locale: Locale; sizes: string; className: string }) {
  return <span className={`${styles.place} ${picture ? "" : styles.cut} ${className}`}>
    {picture && <Image src={picture.src} alt={picture.alt[locale]} fill sizes={sizes} unoptimized={picture.src.startsWith("/file/")} style={{ objectPosition: picture.position }} />}
  </span>;
}
