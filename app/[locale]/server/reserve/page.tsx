import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHead } from "@/components/page-head";
import { SectionPage } from "@/components/section-pages";
import { ReserveHelp, ServerReservation } from "@/components/server-reservation";
import { portalCopy } from "@/lib/portal-copy";
import { fill, reserveCopy } from "@/lib/reserve-copy";
import { scheduleBounds } from "@/lib/reserve-model.mjs";
import { DbAuthError, DbUnavailableError, isDbConfigured } from "@/lib/server/db";
import { isReserveOperator, webMachines, type MachinesAnswer } from "@/lib/server/reserve-db";
import { currentMember, sessionHash } from "@/lib/server/session";
import { isLocale } from "@/lib/site-data";
import {
  cancelAction, changeEndAction, opCancelAction, opStopCalculationAction, reserveAction, takeOverAction,
} from "./actions";
import styles from "./reserve.module.css";

type RouteProps = { params: Promise<{ locale: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: reserveCopy[locale].title, robots: { index: false, follow: false } };
}

/** Members only. The page check is for UX; every ssc.web_* and ssc.op_* function checks the session again. */
export default async function ReservePage({ params }: RouteProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = reserveCopy[locale];
  const portal = portalCopy[locale];
  const signInReady = Boolean(process.env.GOOGLE_CLIENT_ID && isDbConfigured());
  let member = null;
  if (signInReady) {
    try {
      member = await currentMember();
    } catch (error) {
      if (error instanceof DbUnavailableError) redirect(`/${locale}/server`);
      throw error;
    }
  }
  if (!member) redirect(`/${locale}/server`);
  const hash = await sessionHash();
  if (!hash) redirect(`/${locale}/server`);

  const isOperator = isReserveOperator(member.role);
  let data: MachinesAnswer | null = null;
  if (member.linux_account) {
    try {
      const { from, to } = scheduleBounds(new Date());
      data = await webMachines(hash, from, to);
    } catch (error) {
      if (error instanceof DbAuthError || (error as { code?: string }).code === "42501") {
        redirect(`/${locale}/server`);
      }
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
        [copy.spec.mine, `${data!.my_waiting} / ${data!.my_waiting_max}`,
          <ReserveHelp key="help" locale={locale} copy={copy.help} topic="waiting" max={data!.my_waiting_max} />],
      ] : undefined} />
    <section className={`section-v2 ${styles.page}`}>
      <div className="container">
        {!member.linux_account ? <p className="empty-state">{copy.noAccount}</p>
          : !data || data.result !== "ok" || !machine ? <p className={styles.alert} role="alert">{copy.dbDown}</p>
          : <ServerReservation locale={locale} copy={copy} data={data} machine={machine}
              isOperator={isOperator}
              rules={copy.rules.map((rule) => fill(rule, { max: data.my_waiting_max }))}
              reserve={reserveAction} changeEnd={changeEndAction} cancel={cancelAction}
              takeOver={takeOverAction} opCancel={opCancelAction} opStopCalculation={opStopCalculationAction} />}
      </div>
    </section>
  </SectionPage>;
}
