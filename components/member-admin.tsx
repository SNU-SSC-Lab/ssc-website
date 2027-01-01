"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { ACCOUNT_PATTERN, assignableRoles, canEditMember, endsAtOnce, isOwnerOrAbove, type Role } from "@/lib/member-roles.mjs";
import type { AdminCopy } from "@/lib/portal-copy";
import styles from "@/app/[locale]/server/admin/admin.module.css";

export type AdminMember = {
  member_id: string;
  display_name: string;
  email: string;
  role: Role;
  division: string | null;
  generation: number | null;
  linux_account: string | null;
  active: boolean;
  google_linked: boolean;
};

type Filter = "all" | "active" | "pending" | "operators" | "inactive";

const FILTERS: Record<Filter, (m: AdminMember) => boolean> = {
  all: () => true,
  active: (m) => m.active,
  pending: (m) => m.active && !m.linux_account,
  operators: (m) => m.active && isOwnerOrAbove(m.role),
  inactive: (m) => !m.active,
};

/**
 * The organizer member table: search and filters are client-side over the rows the server sent; every save is a
 * Server Action (`save`) that re-checks the session and the organizer role in the database.
 */
export function MemberAdmin({ members, myRole, copy, locale, save, touched, result }: {
  members: AdminMember[]; myRole: Role; copy: AdminCopy; locale: string; save: (data: FormData) => Promise<void>; touched?: string;
  result: { text: string; ok: boolean } | null;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const counts = useMemo(() => Object.fromEntries(
    (Object.keys(FILTERS) as Filter[]).map((key) => [key, members.filter(FILTERS[key]).length])) as Record<Filter, number>,
  [members]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter(FILTERS[filter]).filter((m) => !q
      || [m.display_name, m.email, m.linux_account ?? "", m.division ?? ""].some((v) => v.toLowerCase().includes(q)));
  }, [members, filter, query]);

  return <section className={`st-sheet ${styles.sheet}`} aria-label={copy.adminTitle}>
    <div className={styles.tools}>
      <input type="search" className="st-field" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={copy.search} aria-label={copy.search} />
      <div className={styles.filters} role="group" aria-label={copy.filterBy}>
        {(Object.keys(FILTERS) as Filter[]).map((key) =>
          <button key={key} type="button" className="st-chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {copy.filters[key]} <span>{counts[key]}</span>
          </button>)}
      </div>
    </div>
    {result && <p className={`st-note ${styles.result}`} data-tone={result.ok ? "ok" : undefined} role="status">{result.text}</p>}
    {shown.length === 0 ? <p className="empty-state">{members.length === 0 ? copy.empty : copy.noMatch}</p> :
      <div className={styles.wrap}>
        <table className={styles.table}>
          <thead><tr>
            <th scope="col">{copy.columns.member}</th><th scope="col">{copy.columns.role}</th><th scope="col">{copy.columns.account}</th>
            <th scope="col">{copy.columns.division}</th><th scope="col">{copy.columns.generation}</th>
            <th scope="col">{copy.columns.active}</th><th scope="col"><span className="sr-only">{copy.save}</span></th>
          </tr></thead>
          <tbody>
            {shown.map((m) => <MemberRow key={JSON.stringify(m)} member={m} myRole={myRole} copy={copy} locale={locale} save={save}
                                         touched={touched === m.member_id} />)}
          </tbody>
        </table>
      </div>}
  </section>;
}

function MemberRow({ member, myRole, copy, locale, save, touched }: {
  member: AdminMember; myRole: Role; copy: AdminCopy; locale: string; save: (data: FormData) => Promise<void>; touched: boolean;
}) {
  const [role, setRole] = useState(member.role);
  const [account, setAccount] = useState(member.linux_account ?? "");
  const [active, setActive] = useState(member.active);
  const [division, setDivision] = useState(member.division ?? "");
  const [generation, setGeneration] = useState(member.generation?.toString() ?? "");
  const editable = canEditMember(myRole, member.role);
  const roles = editable ? assignableRoles(myRole) : [member.role];
  const [asked, setAsked] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const ends = endsAtOnce({ active: member.active, account: member.linux_account ?? "" }, { active, account: account.trim() });
  const isAsking = asked && ends.length > 0;
  const askFirst = (event: FormEvent<HTMLFormElement>) => {
    const { submitter } = event.nativeEvent as SubmitEvent;
    if (ends.length === 0 || submitter?.dataset.confirmed) return;
    event.preventDefault();
    setAsked(true);
  };
  const dirty = role !== member.role || account.trim().toLowerCase() !== (member.linux_account ?? "") || active !== member.active
    || division.trim() !== (member.division ?? "") || generation !== (member.generation?.toString() ?? "");
  const form = `member-${member.member_id}`;
  const rowClass = [!member.active && styles.inactive, touched && styles.touched].filter(Boolean).join(" ") || undefined;

  return <><tr className={rowClass}>
    <td className={styles.who}>
      <strong>{member.display_name || "—"}{!member.active && <span className="st-tag">{copy.inactiveBadge}</span>}</strong>
      <span>{member.email} · {copy.columns.google} {member.google_linked ? copy.linked : copy.notLinked}</span>
    </td>
    <td data-label={copy.columns.role}>
      <select className="st-field" disabled={!editable} name="role" form={form} value={role} onChange={(e) => setRole(e.target.value as AdminMember["role"])}
              aria-label={`${copy.columns.role} · ${member.display_name}`}>
        {roles.map((r) => <option key={r} value={r}>{copy.roles[r]}</option>)}
      </select>
    </td>
    <td data-label={copy.columns.account}>
      <input disabled={!editable} name="linux_account" form={form} value={account} onChange={(e) => setAccount(e.target.value)}
             placeholder="ssc01" pattern={ACCOUNT_PATTERN} size={7} className={`st-field ${styles.account}`}
             aria-label={`${copy.columns.account} · ${member.display_name}`} />
    </td>
    <td data-label={copy.columns.division}>
      <input className="st-field" disabled={!editable} name="division" form={form} value={division} onChange={(e) => setDivision(e.target.value)}
        maxLength={50} size={10} placeholder={copy.divisionPlaceholder} aria-label={`${copy.columns.division} · ${member.display_name}`} />
    </td>
    <td data-label={copy.columns.generation}>
      <input className="st-field" disabled={!editable} type="number" name="generation" form={form} value={generation} onChange={(e) => setGeneration(e.target.value)}
        min={1} max={99} step={1} placeholder={copy.generationPlaceholder} aria-label={`${copy.columns.generation} · ${member.display_name}`} />
    </td>
    <td data-label={copy.columns.active}>
      <input className={`st-switch ${styles.active}`} type="checkbox" role="switch" aria-checked={active} disabled={!editable} name="active" form={form}
             checked={active} onChange={(e) => setActive(e.target.checked)} aria-label={`${copy.columns.active} · ${member.display_name}`} />
    </td>
    <td className={styles.save}>
      {editable ? <form id={form} action={save} onSubmit={askFirst}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="member_id" value={member.member_id} />
        <button ref={button} className={`st-btn st-btn--small ${dirty ? "st-btn--primary" : ""}`} type="submit" disabled={!dirty} aria-expanded={ends.length > 0 ? isAsking : undefined}>{copy.save}</button>
      </form> : copy.readOnly}
    </td>
  </tr>
  {isAsking && <EndsAtOnce copy={copy} form={form} name={member.display_name} ends={ends} onClose={() => { setAsked(false); button.current?.focus(); }} />}</>;
}

/** The row under a member: what saving ends for good, before anything is saved. */
function EndsAtOnce({ copy, form, name, ends, onClose }: {
  copy: AdminCopy; form: string; name: string; ends: ReturnType<typeof endsAtOnce>; onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const explain = useId();
  useEffect(() => box.current?.focus(), []);
  return <tr className={styles.askRow}><td colSpan={7}>
    <div ref={box} className={`st-note ${styles.ask}`} role="group" tabIndex={-1} aria-label={`${copy.ends.save} · ${name}`} aria-describedby={explain}
      onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}>
      <div id={explain}>
        {ends.map((what) => <p key={what}>{copy.ends[what]}</p>)}
        <p>{copy.ends.forGood}</p>
      </div>
      <div className={styles.askActions}>
        <button type="submit" form={form} data-confirmed="yes" className="st-btn st-btn--small st-btn--primary">{copy.ends.save}</button>
        <button type="button" className="st-btn st-btn--small" onClick={onClose}>{copy.ends.close}</button>
      </div>
    </div>
  </td></tr>;
}
