import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { recordsCopy } from "@/lib/records-copy";
import { isLocale } from "@/lib/site-data";
import { RecordsScreen, type Search } from "./screen";

type RouteProps = { params: Promise<{ locale: string }>; searchParams: Promise<Search> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: recordsCopy[locale].title, robots: { index: false, follow: false } };
}

/** Members only: the list, with no record picked. */
export default async function RecordsPage({ params, searchParams }: RouteProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <RecordsScreen locale={locale} search={await searchParams} id={null} />;
}
