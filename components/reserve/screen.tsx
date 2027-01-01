"use client";

import styles from "@/app/[locale]/server/reserve/reserve.module.css";
import type { ReserveCopy } from "@/lib/reserve-copy";
import type { Machine, MachinesAnswer } from "@/lib/server/reserve-db";
import { Mine } from "./mine";
import { OperatorReservations } from "./operator";
import { useDbClock, useFormatters, type Action } from "./parts";
import { Planner } from "./planner";
import { Status } from "./status";

type Props = {
  locale: string;
  copy: ReserveCopy;
  data: MachinesAnswer;
  machine: Machine;
  isOperator: boolean;
  rules: string[];
  reserve: Action;
  changeEnd: Action;
  cancel: Action;
  takeOver: Action;
  opCancel: Action;
  opStopCalculation: Action;
};

/** The reservation screen: the three steps with the member's own reservations, what the PC does now, and the rules. */
export function ReserveScreen({ locale, copy, data, machine, isOperator, rules, reserve, changeEnd, cancel, takeOver, opCancel, opStopCalculation }: Props) {
  const now = useDbClock(data.now);
  const fmt = useFormatters(copy, machine.resources);
  const common = { locale, copy, now, fmt };

  return <div className={`st-stack ${styles.screen}`}>
    <Planner {...common} data={data} machine={machine} reserve={reserve}>
      <Mine {...common} items={data.my_reservations} changeEnd={changeEnd} cancel={cancel} />
    </Planner>
    <div className={styles.pair}>
      <Status {...common} data={data} machine={machine} isOperator={isOperator} takeOver={takeOver} opStopCalculation={opStopCalculation} />
      <section className={`st-sheet ${styles.sheet}`} aria-labelledby="reserve-rules">
        <h2 id="reserve-rules">{copy.sections.rules}</h2>
        <ul className={styles.rules}>{rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
      </section>
    </div>
    {isOperator && <OperatorReservations {...common} machine={machine} opCancel={opCancel} />}
  </div>;
}
