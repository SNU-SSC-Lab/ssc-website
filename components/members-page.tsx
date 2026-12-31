import { Page, PageBody, PageHead } from "@/components/steel";
import { namedMembers } from "@/lib/member-directory.mjs";
import { memberGroups, type Locale } from "@/lib/site-data";
import styles from "./content.module.css";

// Members as a directory: one sheet for each group, names in columns (no cards).
export function MembersPage({ locale }: { locale: Locale }) {
  const groups = memberGroups.map((group) => ({ group, members: namedMembers(group.members) as typeof group.members }))
    .filter(({ members }) => members.length > 0);
  const total = groups.reduce((n, { members }) => n + members.length, 0);
  const active = groups.filter(({ group }) => group.key !== "past").reduce((n, { members }) => n + members.length, 0);
  const leaders = groups.find(({ group }) => group.key === "leadership")?.members.length ?? 0;
  // English only, in both languages (like a lab's Members tab).
  const copy = { lead: "The people who learn, build, and connect together. Different disciplines and perspectives come together to shape SSC's next circuit.", past: "The people who helped shape SSC's beginning." };
  const spec: [string, string][] = [["DIRECTORY", String(total)], ["ACTIVE", String(active)], ["LEADERSHIP", String(leaders).padStart(2, "0")], ["GROUPS", String(groups.length).padStart(2, "0")]];

  return <Page locale={locale} path="/members">
    <PageHead id="members-title" title="Members" lead={copy.lead} spec={spec} />
    <PageBody className="st-stack">
      {groups.map(({ group, members }) => {
        const lead = group.key === "leadership", past = group.key === "past";
        return <section className="st-sheet" key={group.key} aria-labelledby={`members-${group.key}`}>
          <header className={styles.between}>
            <h2 id={`members-${group.key}`} className={styles.title}>{group.title[locale]}</h2>
            <p>{past ? copy.past : `${members.length} ${members.length === 1 ? "person" : "people"}`}</p>
          </header>
          <ol className={`${styles.roster}${lead ? ` ${styles.lead}` : ""}${past ? ` ${styles.past}` : ""}`}>
            {members.map(([name, roleKo, roleEn]) => <li key={name}><h3>{name}</h3>{(roleEn ?? roleKo) && <p>{roleEn ?? roleKo}</p>}</li>)}
          </ol>
        </section>;
      })}
    </PageBody>
  </Page>;
}
