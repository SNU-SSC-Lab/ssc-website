import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/page-head";
import { SectionPage } from "@/components/section-pages";
import { ServerControl, WaitForControl } from "@/components/server-control";
import { fill } from "@/lib/reserve-copy";
import { controlCopy } from "@/lib/control-copy";
import { offersActions } from "@/lib/control-model.mjs";
import { portalCopy } from "@/lib/portal-copy";
import { visitControl } from "@/lib/server/control-db";
import { isLocale } from "@/lib/site-data";
import styles from "../portal.module.css";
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

/** Superadmin only, and ssc.op_cockpit decides it. Everybody else gets a page that does not exist. */
export default async function ControlPage({ params }: RouteProps) {
  const { locale, answer, copy, portal, isNamed } = await visit(params);
  const lead = answer.kind === "ok" && offersActions(answer.data.machines) ? copy.lead : copy.leadViewOnly;

  return <SectionPage locale={locale} path="/server/control">
    <PageHead id="control-title"
      label={<><Link className="ds-back" href={`/${locale}/server`} aria-label={`${portal.kicker}: ${portal.back}`}>{portal.kicker}</Link>{isNamed && ` / ${copy.crumb}`}</>}
      title={isNamed ? copy.title : portal.title} lead={isNamed ? lead : undefined} />
    <section className={`section-v2 ${styles.portal}`}>
      <div className="container">
        {answer.kind === "ok" ? <ServerControl copy={copy} initial={answer.data} request={requestAction} apply={applyAction} /> : <WaitForControl kind={answer.kind}
          message={answer.kind === "away" ? copy.away : fill(copy.notReady, { code: answer.code })} />}
      </div>
    </section>
  </SectionPage>;
}
