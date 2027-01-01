import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MemberPage } from "@/components/member-page";
import { OpenFaults, ServerControl, WaitForControl } from "@/components/server-control";
import { fill } from "@/lib/reserve-copy";
import { controlCopy } from "@/lib/control-copy";
import { portalCopy } from "@/lib/portal-copy";
import { visitControl } from "@/lib/server/control-db";
import { DbAuthError, DbUnavailableError } from "@/lib/server/db";
import { currentMember } from "@/lib/server/session";
import { isLocale } from "@/lib/site-data";
import { applyAction, requestAction } from "./actions";

type RouteProps = { params: Promise<{ locale: string }> };

export const dynamic = "force-dynamic";

async function visit(params: RouteProps["params"]) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const answer = await visitControl();
  if (answer.kind === "hidden") notFound();
  // Without the database nobody knows who looks, so the page does not say what it is.
  const isNamed = answer.kind !== "away";
  return { locale, answer, isNamed, copy: controlCopy[locale], portal: portalCopy[locale] };
}

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { copy, portal, isNamed } = await visit(params);
  return { title: isNamed ? copy.title : portal.title, robots: { index: false, follow: false } };
}

/** The name and the menu of a superadmin. The menu names this screen, so it stays away while nobody knows who looks. */
async function whoLooks() {
  try {
    return await currentMember();
  } catch (error) {
    if (error instanceof DbUnavailableError || error instanceof DbAuthError) return undefined;
    throw error;
  }
}

/** Superadmin only, and ssc.op_cockpit decides it. Everybody else gets a page that does not exist. */
export default async function ControlPage({ params }: RouteProps) {
  const member = whoLooks();
  const { locale, answer, copy, portal, isNamed } = await visit(params);
  const { spec } = copy;

  return <MemberPage locale={locale} path="/server/control" member={isNamed ? await member : undefined} id="control-title"
    title={isNamed ? copy.title : portal.title} lead={isNamed ? copy.lead : undefined} spec={answer.kind === "ok" ? [
      [spec.machines, fill(spec.machineCount, { n: answer.data.machines.length })],
      [spec.faults, <OpenFaults key="faults" copy={spec} initial={answer.data.open_incidents.length} />],
    ] : undefined}>
    {answer.kind === "ok" ? <ServerControl copy={copy} initial={answer.data} request={requestAction} apply={applyAction} /> : <WaitForControl kind={answer.kind}
      message={answer.kind === "away" ? copy.away : fill(copy.notReady, { code: answer.code })} />}
  </MemberPage>;
}
