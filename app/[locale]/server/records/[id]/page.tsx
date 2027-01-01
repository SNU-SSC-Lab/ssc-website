import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { recordsCopy } from "@/lib/records-copy";
import { readRecordId } from "@/lib/records-model.mjs";
import { isLocale } from "@/lib/site-data";
import { RecordsScreen, type Search } from "../screen";

type RouteProps = { params: Promise<{ locale: string; id: string }>; searchParams: Promise<Search> };

export const dynamic = "force-dynamic";

// The title of the record stays out of the tab: the club shares computers, and a browser keeps the names of tabs.
export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: recordsCopy[locale].title, robots: { index: false, follow: false } };
}

/** Members only: the list with this record beside it. The search and the AI tools link here. */
export default async function RecordPage({ params, searchParams }: RouteProps) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  // no record has the ID 0, and asking for it still checks the session
  return <RecordsScreen locale={locale} search={await searchParams} id={readRecordId(id) ?? 0} />;
}
