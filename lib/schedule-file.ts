import scheduleData from "@/data/schedule.json";
import { toIcs, validateSchedule } from "@/lib/schedule.mjs";
import type { Locale } from "@/lib/site-data";

/** data/schedule.json as a calendar file. A new file comes with the next build, when the automation server commits new events. */
export function calendarFile(locale: Locale) {
  return new Response(toIcs(validateSchedule(scheduleData), { locale }), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="snu-semicon.ics"',
    },
  });
}
