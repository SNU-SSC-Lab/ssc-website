import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHead } from "@/components/page-head";
import { SectionPage } from "@/components/section-pages";
import { ServerReservation } from "@/components/server-reservation";
import { portalCopy } from "@/lib/portal-copy";
import { fill, reserveCopy } from "@/lib/reserve-copy";
import { DAY } from "@/lib/reserve-model.mjs";
import { DbUnavailableError, isDbConfigured } from "@/lib/server/db";
import { MOCK_MEMBER, mockMode, webMachines, type MachinesAnswer } from "@/lib/server/reserve-db";
import { currentMember, sessionHash } from "@/lib/server/session";
import { isLocale } from "@/lib/site-data";
import { cancelAction, changeEndAction, freeSeatAction, reserveAction } from "./actions";
import styles from "./reserve.module.css";

type RouteProps = { params: Promise<{ locale: string }> };

export const dynamic = "force-dynamic";

/** How far ahead the schedule asks for reservations. The 2-week view pages inside this window. */
const WINDOW_DAYS = 28;

/** From yesterday (so running reservations show) to WINDOW_DAYS later. */
function scheduleWindow(): [Date, Date] {
  const from = new Date(Date.now() - DAY);
  return [from, new Date(from.getTime() + WINDOW_DAYS * DAY)];
}

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: reserveCopy[locale].title, robots: { index: false, follow: false } };
}

/** Members only. The page check is for UX; every ssc.web_* function checks the session again. */
export default async function ReservePage({ params }: RouteProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = reserveCopy[locale];
  const portal = portalCopy[locale];
  const mock = mockMode();
  const signInReady = Boolean(process.env.GOOGLE_CLIENT_ID && isDbConfigured());
  let member = null;
  if (mock) {
    member = MOCK_MEMBER;
  } else if (signInReady) {
    try {
      member = await currentMember();
    } catch (error) {
      if (error instanceof DbUnavailableError) redirect(`/${locale}/server`);
      throw error;
    }
  }
  if (!member) redirect(`/${locale}/server`);
  const hash = mock ? Buffer.alloc(32) : await sessionHash();
  if (!hash) redirect(`/${locale}/server`);

  let data: MachinesAnswer | null = null;
  if (member.linux_account) {
    try {
      data = await webMachines(hash, ...scheduleWindow());
    } catch (error) {
      if ((error as { code?: string }).code === "42501") redirect(`/${locale}/server`);
      console.error("web_machines failed", (error as { code?: string }).code ?? error);
    }
  }
  const machine = data?.result === "ok" ? data.machines[0] ?? null : null;
  const seatCount = machine?.resources.filter((r) => r.name !== "ram_gib").reduce((n, r) => n + r.capacity, 0);
  const ram = machine?.resources.find((r) => r.name === "ram_gib");

  return <SectionPage locale={locale} path="/server/reserve">
    <PageHead id="reserve-title"
      label={<><Link className="ds-back" href={`/${locale}/server`} aria-label={portal.back}>{portal.kicker}</Link> / {copy.crumb}</>}
      title={copy.title} lead={copy.lead}
      spec={machine ? [
        [copy.spec.machine, machine.name],
        [copy.spec.seats, String(seatCount)],
        [copy.spec.memory, `${ram?.capacity ?? 0} GiB`],
        [copy.spec.mine, `${data!.my_waiting} / ${data!.my_waiting_max}`],
      ] : undefined} />
    <section className={`section-v2 ${styles.page}`}>
      <div className="container">
        {mock && <p className={styles.mock} role="note">{copy.mock}</p>}
        {!member.linux_account ? <p className="empty-state">{copy.noAccount}</p>
          : !data || data.result !== "ok" || !machine ? <p className={styles.alert} role="alert">{copy.dbDown}</p>
          : <ServerReservation locale={locale} copy={copy} data={data} machine={machine}
              rules={copy.rules.map((rule) => fill(rule, { max: data.my_waiting_max }))}
              reserve={reserveAction} changeEnd={changeEndAction} cancel={cancelAction} freeSeat={freeSeatAction} />}
      </div>
    </section>
  </SectionPage>;
}
