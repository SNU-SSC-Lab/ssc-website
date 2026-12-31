"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageHead } from "@/components/page-head";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { categoryLabel, eventDate, generationLabel, localized } from "@/lib/gallery.mjs";
import type { GalleryEvent } from "@/lib/gallery-data";
import type { Locale } from "@/lib/site-data";

const copy = {
  ko: { photos: "사진", back: "← 갤러리로", open: "크게 보기:", close: "닫기", prev: "이전 사진", next: "다음 사진",
        credit: "사진" },
  en: { photos: "PHOTOS", back: "← Back to gallery", open: "View larger:", close: "Close", prev: "Previous photo",
        next: "Next photo", credit: "Photos" },
} as const;

/** One event's album: every published photo, opened one at a time in a lightbox (Esc, ← →). The browser keeps the focus
 *  inside the open <dialog> and gives it back to the photo when it closes. */
export function GalleryAlbumPage({ locale, event }: { locale: Locale; event: GalleryEvent }) {
  const text = copy[locale];
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const count = event.photos.length;
  const title = localized(event.title, locale) as string;
  const spec = [["DATE", eventDate(event)], ["CATEGORY", categoryLabel(event.category, locale)],
    ["GENERATION", generationLabel(event.generation, locale)], ["PHOTOS", String(count).padStart(2, "0")]]
    .filter((row): row is string[] => Boolean(row[1]));

  const isOpen = open !== null;
  const turn = useCallback((by: number) => setOpen((i) => (i === null ? i : (i + by + count) % count)), [count]);
  useEffect(() => {
    const box = dialog.current;
    if (!isOpen || !box) return;
    // on the window, because a click on the photo leaves no focus inside the dialog
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") turn(1);
      else if (e.key === "ArrowLeft") turn(-1);
    };
    box.showModal();
    window.addEventListener("keydown", onKey);
    document.body.classList.add("overlay-open");
    return () => {
      box.close();
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("overlay-open");
    };
  }, [isOpen, turn]);

  const photo = open === null ? null : event.photos[open];

  return <>
    <SiteHeader locale={locale} path="/gallery" />
    <main className="ds-page">
      <PageHead id="album-title" label={<><Link className="ds-back" href={`/${locale}/gallery`}>4 / GALLERY</Link> / ALBUM</>}
        title={title} lead={localized(event.description, locale) as string | null} spec={spec} />
      <section className="ds-section" aria-label={`${title} · ${text.photos}`}>
        <div className="container">
          <div className="gallery-album__grid">
            {event.photos.map((item, index) => {
              const alt = localized(item.alt, locale) as string;
              const caption = localized(item.caption, locale) as string | null;
              return <figure key={item.id}>
                <button type="button" onClick={() => setOpen(index)}
                  aria-label={`${text.open} ${caption ?? alt}`}>
                  <Image src={item.thumb} alt={alt} width={item.width} height={item.height} unoptimized />
                </button>
                {caption && <figcaption>{String(index + 1).padStart(2, "0")} / {caption}</figcaption>}
              </figure>;
            })}
          </div>
          <p className="gallery-album__back"><Link className="ds-back" href={`/${locale}/gallery`}>{text.back}</Link></p>
          {event.credit && <p className="gallery-album__credit">{text.credit}: {event.credit}</p>}
        </div>
      </section>
    </main>
    <SiteFooter locale={locale} />
    <dialog ref={dialog} className="gallery-lightbox" aria-label={title} onClose={() => setOpen(null)}
      onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(null); }}>
      {photo && open !== null && <figure>
        <button className="modal-close" onClick={() => setOpen(null)} aria-label={text.close}>×</button>
        <Image src={photo.src} alt={localized(photo.alt, locale) as string} width={photo.width} height={photo.height}
          unoptimized priority />
        <figcaption>
          <span>{String(open + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}</span>
          {photo.caption && <span>{localized(photo.caption, locale)}</span>}
        </figcaption>
        {count > 1 && <>
          <button className="gallery-lightbox__nav gallery-lightbox__nav--prev" aria-label={text.prev}
            onClick={() => turn(-1)}>‹</button>
          <button className="gallery-lightbox__nav gallery-lightbox__nav--next" aria-label={text.next}
            onClick={() => turn(1)}>›</button>
        </>}
      </figure>}
    </dialog>
  </>;
}
