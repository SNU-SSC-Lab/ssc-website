import Image from "next/image";
import Link from "next/link";
import { Page, PageBody, PageHead } from "@/components/steel";
import { categoryLabel, eventDate, generationLabel, localized } from "@/lib/gallery.mjs";
import { galleryCover, galleryEvents } from "@/lib/gallery-data";
import { landing, type Locale } from "@/lib/landing-data";
import styles from "./gallery.module.css";

const copy = {
  ko: { photos: (n: number) => `사진 ${n}장`, open: "앨범 보기:", empty: "공개된 앨범 없음" },
  en: { photos: (n: number) => `${n} photo${n === 1 ? "" : "s"}`, open: "Open album:", empty: "No albums yet" },
} as const;

/** Published events (data/gallery.json), newest first; each card opens the event's album. */
export function GalleryPage({ locale }: { locale: Locale }) {
  const { nav, gallerySection } = landing[locale];
  const text = copy[locale];
  return <Page locale={locale} path="/gallery">
    <PageHead id="gallery-title" title={nav.gallery} lead={gallerySection.description}
      spec={galleryEvents.length > 0 ? [
        ["ALBUMS", String(galleryEvents.length).padStart(2, "0")],
        ["PHOTOS", String(galleryEvents.reduce((n, event) => n + event.photos.length, 0)).padStart(2, "0")],
        ["LATEST", eventDate(galleryEvents[0])],
      ] : undefined} />
    <PageBody>
      {galleryEvents.length === 0 ? <p className="st-sheet">{text.empty}</p> : <ul className={styles.albums}>
        {galleryEvents.map((event) => {
          const cover = galleryCover(event);
          const title = localized(event.title, locale) as string;
          const kind = [categoryLabel(event.category, locale), generationLabel(event.generation, locale)].filter(Boolean).join(" · ");
          return <li key={event.id}><Link className={`st-sheet ${styles.album}`} href={`/${locale}/gallery/${event.slug}`} aria-label={`${text.open} ${title}`}>
            {/* already resized WebP from the automation; serving it as is keeps the Hobby image quota untouched */}
            <Image className="st-thumb" src={cover.thumb} alt={localized(cover.alt, locale) as string} width={cover.width} height={cover.height} unoptimized />
            <span>
              <small>{kind}<time>{eventDate(event)}</time></small>
              <b>{title}</b>
              <em>{text.photos(event.photos.length)}</em>
            </span>
          </Link></li>;
        })}
      </ul>}
    </PageBody>
  </Page>;
}
