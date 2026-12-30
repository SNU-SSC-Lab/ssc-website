// The shape of a guide in content/guides. A guide is only data; how it looks is up to
// app/[locale]/server/guides/[slug]/page.tsx.

/** One paragraph or one cell. `code` is what the reader types, `strong` what they must not miss. */
export type Text = string | (string | { code: string } | { strong: string })[];

/** A picture in light and dark: `file` "/images/guides/x/y" stands for y-light.webp and y-dark.webp under public.
 *  `width` is the widest that it is shown, so a sharp picture has twice as many pixels. */
export type Picture = { file: string; alt: string; width: number; height: number };

export type Table = { head?: string[]; rows: Text[][] };

/** `id` is the address of the section (…/tcad#rules). Links lead to it from elsewhere, so it does not change. */
export type Section = {
  id: string;
  title: string;
  text?: Text[];
  pictures?: Picture[];
  table?: Table;
  folded?: boolean;
  sections?: Section[];
};

export type Guide = {
  slug: string;
  title: string;
  date: string;
  pinned: boolean;
  lead: string;
  notice?: { badge: string; text: Text };
  action?: { label: string; path: string };
  sections: Section[];
};

export const allSections = (sections: Section[]): Section[] =>
  sections.flatMap((section) => [section, ...allSections(section.sections ?? [])]);

export const pictureFile = (picture: Picture, theme: "light" | "dark") => `${picture.file}-${theme}.webp`;
