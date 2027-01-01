"use client";

import { useState } from "react";
import styles from "@/app/[locale]/server/reserve/reserve.module.css";
import type { ReserveCopy } from "@/lib/reserve-copy";
import { slotTimes } from "@/lib/reserve-model.mjs";
import { keepFields } from "./parts";

const SLOTS = slotTimes();

/** The day and the half hour at which a reservation ends. An end between two half hours stays a choice of its own. */
export function EndFields<T extends { day: string; time: string }>({ copy, end, min, onChange }: { copy: ReserveCopy; end: T; min: string; onChange: (end: T) => void }) {
  return <>
    <label>{copy.end} {copy.date}
      <input className="st-field" type="date" value={end.day} min={min} onChange={(e) => onChange({ ...end, day: e.target.value })} required />
    </label>
    <label>{copy.end} {copy.time}
      <select className="st-field" value={end.time} onChange={(e) => onChange({ ...end, time: e.target.value })}>
        {SLOTS.includes(end.time) ? null : <option value={end.time}>{end.time}</option>}
        {SLOTS.map((t) => <option key={t} value={t}>{t}</option>)}
      </select>
    </label>
  </>;
}

/** What an operator does to somebody else's reservation or calculation, always with a reason. */
export function ReasonForm({ locale, copy, action, pending, explain, submit, hidden, onClose }: {
  locale: string; copy: ReserveCopy; action: (data: FormData) => void; pending: boolean; explain: string; submit: string;
  hidden: Record<string, string>; onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  return <form action={action} onReset={keepFields} className={styles.form}>
    <p>{explain}</p>
    <input type="hidden" name="locale" value={locale} />
    {Object.entries(hidden).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
    <label>{copy.reasonLabel}
      <input type="text" name="reason" className="st-field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={copy.reasonPlaceholder} maxLength={500} required />
    </label>
    <div className={styles.actions}>
      <button type="submit" className="st-btn st-btn--small st-btn--primary" disabled={pending || !reason.trim()}>{submit}</button>
      <button type="button" className="st-btn st-btn--small" onClick={onClose}>{copy.takeOverKeep}</button>
    </div>
  </form>;
}
