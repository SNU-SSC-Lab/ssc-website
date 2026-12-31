const MONTH_NAMES = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];

/**
 * Notices by month, the newest month and the newest day first. `date` is a whole day ("2027-01-02").
 * @template {{ date: string }} T
 * @param {readonly T[]} notices
 * @returns {{ key: string, year: string, mm: string, name: string, items: T[] }[]}
 */
export function byMonth(notices) {
  /** @type {Map<string, T[]>} */
  const months = new Map();
  for (const notice of [...notices].sort((a, b) => b.date.localeCompare(a.date))) {
    const key = notice.date.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), notice]);
  }
  return [...months].map(([key, items]) => {
    const [year, mm] = key.split("-");
    return { key, year, mm, name: MONTH_NAMES[Number(mm) - 1], items };
  });
}
