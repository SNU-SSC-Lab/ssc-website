"use client";

import { useSyncExternalStore } from "react";
import { ChipLink } from "@/components/chip/chip-link";
import type { Locale } from "@/lib/site-data";
import scheduleData from "@/data/schedule.json";
import { formatRange, kstToday, localized, upcoming } from "@/lib/schedule.mjs";
import styles from "./home-page.module.css";

const noSubscription = () => () => {};
const copy = {
  ko: { title: "다가오는 일정", all: "전체 일정", sample: "예시" },
  en: { title: "Upcoming", all: "Full schedule", sample: "Example" },
} as const;

/** The next three public events on the home page; rendered in the browser, where "today" is known. */
export function UpcomingSchedule({ locale }: { locale: Locale }) {
  const today = useSyncExternalStore(noSubscription, () => kstToday(), () => null);
  if (today === null) return null;
  const items = upcoming(scheduleData.items, today, 3) as typeof scheduleData.items;
  if (!items.length) return null;
  const lanes = Object.fromEntries(scheduleData.lanes.map((lane) => [lane.id, localized(lane.label, locale)]));
  const text = copy[locale];
  return <section className={styles.schedule} aria-labelledby="upcoming-title">
    <div className={styles.scheduleHead}>
      <h2 id="upcoming-title">{text.title}{scheduleData.sample && <small> {text.sample}</small>}</h2>
      <ChipLink href={`/${locale}/schedule`}>{text.all} <span aria-hidden="true">→</span></ChipLink>
    </div>
    <ol>{items.map((item) => <li key={item.id} className="st-sheet">
      <time dateTime={item.start}>{formatRange(item)}{item.time ? ` · ${item.time}` : ""}</time>
      <strong>{localized(item.title, locale)}</strong>
      <span>{lanes[item.lane]}</span>
    </li>)}</ol>
  </section>;
}
