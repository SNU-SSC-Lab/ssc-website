import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MemberPage, machinesNow } from "@/components/member-page";
import { ReserveHelp } from "@/components/reserve/parts";
import { ReserveScreen } from "@/components/reserve/screen";
import { fill, reserveCopy } from "@/lib/reserve-copy";
import { DbAuthError, DbUnavailableError, isDbConfigured } from "@/lib/server/db";
import { isReserveOperator, type MachinesAnswer } from "@/lib/server/reserve-db";
import { currentMember } from "@/lib/server/session";
import { isLocale } from "@/lib/site-data";
import {
  cancelAction, changeEndAction, opCancelAction, opStopCalculationAction, reserveAction, takeOverAction,
} from "./actions";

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
  const signInReady = Boolean(process.env.GOOGLE_CLIENT_ID && isDbConfigured());
  let member = null;
  if (signInReady) {
    try {
      member = await currentMember();
    } catch (error) {
      if (!(error instanceof DbUnavailableError)) throw error;
      // not the sign-in page: whoever has just booked would think that nothing was booked
      return <MemberPage locale={locale} path="/server/reserve" member={undefined} id="reserve-title" title={copy.title} lead={copy.lead}>
        <section className="st-sheet"><p className="st-note" role="alert">{copy.dbDown}</p></section>
      </MemberPage>;
    }
  }
  if (!member) redirect(`/${locale}/server`);
  let data: MachinesAnswer | null = null;
  if (member.linux_account) {
    try {
      data = await machinesNow();
    } catch (error) {
      if (error instanceof DbAuthError || (error as { code?: string }).code === "42501") {
        redirect(`/${locale}/server`);
      }
      console.error("web_machines failed", (error as { code?: string }).code ?? error);
    }
  }
  const machine = data?.result === "ok" ? data.machines[0] ?? null : null;

  return <MemberPage locale={locale} path="/server/reserve" member={member} id="reserve-title" title={copy.title} lead={copy.lead}
    spec={machine ? [
      [machine.name, machine.open ? copy.machineOpen : copy.machineClosed],
      [copy.spec.mine, fill(copy.plan.upcomingValue, { n: data!.my_waiting, max: data!.my_waiting_max }),
        <ReserveHelp key="help" locale={locale} copy={copy.help} topic="waiting" max={data!.my_waiting_max} />],
    ] : undefined}>
    {!member.linux_account ? <section className="st-sheet"><p className="st-note">{copy.noAccount}</p></section>
      : !data || !machine ? <section className="st-sheet"><p className="st-note" role="alert">{copy.dbDown}</p></section>
      : <ReserveScreen locale={locale} copy={copy} data={data} machine={machine} isOperator={isReserveOperator(member.role)}
          rules={copy.rules.map((rule) => fill(rule, { max: data.my_waiting_max }))}
          reserve={reserveAction} changeEnd={changeEndAction} cancel={cancelAction}
          takeOver={takeOverAction} opCancel={opCancelAction} opStopCalculation={opStopCalculationAction} />}
  </MemberPage>;
}
