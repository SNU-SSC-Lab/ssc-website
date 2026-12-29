"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Section } from "@/components/records";
import { equipmentActions, daysFrom } from "@/lib/equipment-model.mjs";
import type { EquipmentCopy } from "@/lib/equipment-copy";
import type {
  Board,
  EquipmentAnswer,
  EquipmentResult,
  Loan,
  Locker,
} from "@/lib/server/equipment-db";
import {
  equipmentAction,
  type ActionState,
} from "@/app/[locale]/server/equipment/actions";
import shared from "@/app/[locale]/server/records/records.module.css";
import styles from "@/app/[locale]/server/equipment/equipment.module.css";

type Common = {
  copy: EquipmentCopy;
  locale: string;
  onAnswer: (answer: EquipmentResult) => void;
};
const SUCCESS = new Set([
  "booked",
  "unchanged",
  "cancelled",
  "picked_up",
  "returned",
  "extended",
  "updated",
  "resolved",
]);
const Hidden = ({ name, value }: { name: string; value: string | number }) => (
  <input type="hidden" name={name} value={value} />
);
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className={shared.field}>
      <span>{label}</span>
      {children}
    </label>
  );
}
function DayFields({ copy, today }: { copy: EquipmentCopy; today: string }) {
  return (
    <>
      <Field label={copy.from}>
        <input type="date" name="starts_on" defaultValue={today} required />
      </Field>
      <Field label={copy.to}>
        <input type="date" name="ends_on" defaultValue={today} required />
      </Field>
    </>
  );
}
function YesNo({
  label,
  name,
  copy,
  value,
  required = true,
}: {
  label: string;
  name: string;
  copy: EquipmentCopy;
  value?: boolean;
  required?: boolean;
}) {
  return (
    <Field label={label}>
      <select
        name={name}
        defaultValue={value === undefined ? "" : String(value)}
        required={required}
      >
        <option value="">{copy.choose}</option>
        <option value="true">{copy.yes}</option>
        <option value="false">{copy.no}</option>
      </select>
    </Field>
  );
}
function BoardSelect({ items, copy }: { items: Board[]; copy: EquipmentCopy }) {
  return (
    <Field label={copy.board}>
      <select name="item" required>
        {items.map((b) => (
          <option key={b.id} value={b.id} disabled={!!b.refusal}>
            {b.model} · {b.case_label}
            {b.refusal ? ` · ${copy.results[b.refusal]}` : ""}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** The UUID survives an uncertain answer; a confirmed write starts a new request. */
function EquipmentForm({
  copy,
  locale,
  onAnswer,
  kind,
  submit,
  children,
  disabled = false,
  makeId = false,
  reset = false,
}: Common & {
  kind: string;
  submit: string;
  children?: ReactNode;
  disabled?: boolean;
  makeId?: boolean;
  reset?: boolean;
}) {
  const request = useRef({ signature: "", id: "" });
  const form = useRef<HTMLFormElement>(null);
  const [state, act, pending] = useActionState(
    async (prev: ActionState, data: FormData) => {
      if (makeId) {
        const signature = JSON.stringify([...data.entries()]);
        if (request.current.signature !== signature)
          request.current = { signature, id: crypto.randomUUID() };
        data.set("id", request.current.id);
      }
      const answer = await equipmentAction(prev, data);
      if (answer) {
        onAnswer(answer.answer);
        if (SUCCESS.has(answer.answer.result))
          request.current = { signature: "", id: "" };
      }
      if (reset) form.current?.reset();
      return answer;
    },
    null,
  );
  return (
    <form
      ref={form}
      action={act}
      onReset={reset ? undefined : (event) => event.preventDefault()}
      className={styles.form}
      data-equipment-action={kind}
    >
      <Hidden name="locale" value={locale} />
      <Hidden name="kind" value={kind} />
      <fieldset disabled={disabled || pending} className={styles.fields}>
        {children}
        <button
          type="submit"
          className={
            kind === "reserve" ? shared.smallPrimary : shared.smallButton
          }
        >
          {pending ? copy.pending : submit}
        </button>
      </fieldset>
      {state && !SUCCESS.has(state.answer.result) && (
        <p className={shared.alert} role="status">
          {copy.results[state.answer.result] ?? copy.results.unreachable}
        </p>
      )}
    </form>
  );
}

function LockerView({ loan, copy }: { loan: Loan; copy: EquipmentCopy }) {
  const fetching = useRef<AbortController | null>(null);
  const [locker, setLocker] = useState<Locker | null>(null),
    [message, setMessage] = useState(""),
    [pending, setPending] = useState(false);
  useEffect(() => {
    const hide = () => {
      fetching.current?.abort();
      setLocker(null);
    };
    const visibility = () => {
      if (document.hidden) hide();
    };
    window.addEventListener("pagehide", hide);
    window.addEventListener("popstate", hide);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      fetching.current?.abort();
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("popstate", hide);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  async function show() {
    const request = new AbortController();
    fetching.current = request;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/equipment/locker/${loan.id}`, {
        cache: "no-store",
        credentials: "same-origin",
        signal: request.signal,
      });
      const data = await response.json();
      if (request.signal.aborted) return;
      if (response.ok && data.locker) setLocker(data.locker);
      else {
        setLocker(null);
        setMessage(copy.results[data.result] ?? copy.results.hidden);
      }
    } catch {
      if (!request.signal.aborted) setMessage(copy.results.unreachable);
    } finally {
      setPending(false);
    }
  }
  return (
    <div className={styles.locker}>
      <strong>{copy.locker}</strong>
      {locker ? (
        <dl className={styles.secret}>
          <div>
            <dt>{copy.location}</dt>
            <dd>{locker.location}</dd>
          </div>
          <div>
            <dt>{copy.passcode}</dt>
            <dd>{locker.passcode}</dd>
          </div>
        </dl>
      ) : (
        <span>{copy.masked}</span>
      )}
      {loan.locker_available && (
        <button
          type="button"
          className={shared.smallButton}
          disabled={pending}
          aria-expanded={!!locker}
          onClick={() => (locker ? setLocker(null) : void show())}
        >
          {pending ? copy.pending : locker ? copy.hide : copy.show}
        </button>
      )}
      {!loan.locker_available && loan.pickup_refusal && (
        <p>{copy.results[loan.pickup_refusal]}</p>
      )}
      <small>{copy.lockerHint}</small>
      {message && <p role="status">{message}</p>}
    </div>
  );
}

export function ServerEquipment({
  data,
  copy,
  locale,
  owner,
  admin,
  members,
  version,
}: {
  data: EquipmentAnswer;
  copy: EquipmentCopy;
  locale: string;
  owner: boolean;
  admin: boolean;
  members: { id: string; name: string }[];
  version: string;
}) {
  const [answer, setAnswer] = useState<EquipmentResult | null>(null);
  const router = useRouter();
  const common = { copy, locale, onAnswer: setAnswer };
  const weekday = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-GB", {
    weekday: "short",
    timeZone: "UTC",
  });
  const dates = new Map<string, string>();
  const fmt = (day: string) => {
    if (!dates.has(day))
      dates.set(
        day,
        `${day.slice(5, 7)}/${day.slice(8)}(${weekday.format(new Date(`${day}T00:00:00Z`))})`,
      );
    return dates.get(day)!;
  };
  const days = daysFrom(data.today, 28) as string[];
  return (
    <>
      <div className={styles.heading}>
        <p>
          {copy.today} {data.today}
        </p>
        <button
          type="button"
          className={shared.smallButton}
          onClick={() => router.refresh()}
        >
          {copy.refresh}
        </button>
      </div>
      {answer && (
        <p
          className={SUCCESS.has(answer.result) ? shared.ok : shared.alert}
          role="status"
        >
          {copy.results[answer.result] ?? copy.results.unreachable}
        </p>
      )}
      <Section label="1 / MY BOARDS" id="equipment-mine" title={copy.mine}>
        {!data.my_reservations.length ? (
          <p className={shared.muted}>{copy.empty}</p>
        ) : (
          <ul className={shared.rows}>
            {data.my_reservations.map((loan) => {
              const board = data.items.find((b) => b.id === loan.item_id),
                actions = equipmentActions(loan, data.refusal);
              return (
                <li key={loan.id} className={styles.loan} data-loan={loan.id}>
                  <div className={styles.heading}>
                    <strong>
                      {board?.model} · {copy.case} {board?.case_label}
                    </strong>
                    <span>
                      {copy.statuses[loan.status]}
                      {loan.status === "picked_up" && loan.ends_on < data.today
                        ? ` · ${copy.overdue}`
                        : ""}
                    </span>
                  </div>
                  <p>
                    {fmt(loan.starts_on)} → {copy.due} {fmt(loan.ends_on)}
                    {loan.pickup_until
                      ? ` · ${copy.pickupUntil} ${fmt(loan.pickup_until)}`
                      : ""}
                  </p>
                  <LockerView
                    key={`${loan.id}:${version}`}
                    loan={loan}
                    copy={copy}
                  />
                  <div className={styles.actionRow}>
                    {actions.includes("pickup") && (
                      <EquipmentForm
                        {...common}
                        kind="pickup"
                        submit={copy.pickup}
                      >
                        <Hidden name="id" value={loan.id} />
                      </EquipmentForm>
                    )}
                    {actions.includes("cancel") && (
                      <EquipmentForm
                        {...common}
                        kind="cancel"
                        submit={copy.cancel}
                      >
                        <Hidden name="id" value={loan.id} />
                      </EquipmentForm>
                    )}
                  </div>
                  {actions.includes("extend") && (
                    <EquipmentForm
                      {...common}
                      kind="extend"
                      submit={copy.extend}
                    >
                      <Hidden name="id" value={loan.id} />
                      <Field label={copy.to}>
                        <input
                          name="ends_on"
                          type="date"
                          required
                          defaultValue={loan.ends_on}
                        />
                      </Field>
                    </EquipmentForm>
                  )}
                  {actions.includes("return") && (
                    <details>
                      <summary>{copy.return}</summary>
                      <EquipmentForm
                        {...common}
                        kind="return"
                        submit={copy.return}
                      >
                        <Hidden name="id" value={loan.id} />
                        <YesNo
                          copy={copy}
                          label={copy.hasCable}
                          name="has_cable"
                        />
                        <YesNo copy={copy} label={copy.usable} name="usable" />
                        <Field label={copy.note}>
                          <textarea name="note" maxLength={1000} />
                        </Field>
                      </EquipmentForm>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Section>
      <Section label="2 / RESERVE" id="equipment-reserve" title={copy.reserve}>
        {data.refusal && (
          <p className={shared.alert}>{copy.results[data.refusal]}</p>
        )}
        <EquipmentForm
          {...common}
          kind="reserve"
          submit={copy.reserve}
          makeId
          disabled={!!data.refusal || !data.items.some((b) => !b.refusal)}
        >
          <BoardSelect items={data.items} copy={copy} />
          <DayFields copy={copy} today={data.today} />
        </EquipmentForm>
        <p className={shared.muted}>{copy.rules}</p>
      </Section>
      <Section label="3 / BOARDS" id="equipment-boards" title={copy.boards}>
        <p className={shared.muted}>
          {copy.free} □ · {copy.busy} ▧ · {copy.own} ■ · {copy.blocked} —
        </p>
        {[...new Set(data.items.map((b) => b.model))].map((model) => (
          <div key={model} className={styles.modelGroup}>
            <h3 className={styles.model}>{model}</h3>
            <div
              className={styles.calendar}
              tabIndex={0}
              role="region"
              aria-label={model}
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">{copy.board}</th>
                    {days.map((day) => (
                      <th key={day} scope="col">
                        <time dateTime={day}>{fmt(day)}</time>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.items
                    .filter((b) => b.model === model)
                    .map((board) => (
                      <tr key={board.id}>
                        <th scope="row">
                          {copy.case} {board.case_label}
                          <small>
                            {copy.cable} ·{" "}
                            {board.has_cable ? copy.cableYes : copy.cableNo}
                          </small>
                          <small>{copy.conditions[board.condition]}</small>
                          {board.refusal && (
                            <small>{copy.results[board.refusal]}</small>
                          )}
                        </th>
                        {days.map((day) => {
                          const held = board.reservations.filter(
                            (r) => r.starts_on <= day && r.ends_on >= day,
                          );
                          const mine = held.some((r) => r.mine),
                            blocked = !!board.refusal;
                          return (
                            <td
                              key={day}
                              data-taken={
                                blocked
                                  ? "blocked"
                                  : mine
                                    ? "mine"
                                    : held.length
                                      ? "other"
                                      : undefined
                              }
                              aria-label={`${fmt(day)} · ${blocked ? copy.blocked : mine ? copy.own : held.length ? copy.busy : copy.free}`}
                            >
                              {blocked
                                ? "—"
                                : mine
                                  ? "■"
                                  : held.length
                                    ? "▧"
                                    : "□"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </Section>
      {owner && (
        <Section
          label="4 / ORGANIZER"
          id="equipment-owner"
          title={copy.operator}
        >
          <details>
            <summary>{copy.assign}</summary>
            <EquipmentForm
              {...common}
              kind="assign"
              submit={copy.assign}
              makeId
            >
              <Field label={copy.member}>
                <select name="member" required>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
              <BoardSelect items={data.items} copy={copy} />
              <DayFields copy={copy} today={data.today} />
              <Field label={copy.reason}>
                <input name="reason" required maxLength={1000} />
              </Field>
            </EquipmentForm>
          </details>
          {data.items.map((board) => (
            <details key={`${board.id}:${board.updated_at}`}>
              <summary>
                {board.model} · {copy.case} {board.case_label}
              </summary>
              {board.reservations
                .filter((r) => r.id)
                .map((r) => (
                  <ResolveForm
                    key={`${r.id}:${r.status}`}
                    {...common}
                    booking={r}
                    today={data.today}
                  />
                ))}
              <EquipmentForm {...common} kind="update" submit={copy.save}>
                <Hidden name="item" value={board.id} />
                <Hidden name="updated_at" value={board.updated_at ?? ""} />
                <Field label={copy.state}>
                  <select name="condition" defaultValue={board.condition}>
                    {Object.entries(copy.conditions).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Field>
                <YesNo
                  copy={copy}
                  label={copy.cable}
                  name="has_cable"
                  value={board.has_cable}
                />
                <Field label={copy.asset}>
                  <input
                    name="asset_code"
                    defaultValue={board.asset_code ?? ""}
                    maxLength={200}
                  />
                </Field>
                <Field label={copy.note}>
                  <textarea
                    name="note"
                    defaultValue={board.note ?? ""}
                    maxLength={1000}
                  />
                </Field>
              </EquipmentForm>
            </details>
          ))}
          {admin && (
            <details>
              <summary>{copy.lockerSet}</summary>
              <p>{copy.lockerSetHint}</p>
              <EquipmentForm
                {...common}
                kind="locker"
                submit={copy.lockerSave}
                reset
              >
                <Field label={copy.location}>
                  <input
                    name="location"
                    maxLength={200}
                    autoComplete="off"
                    required
                  />
                </Field>
                <Field label={copy.passcode}>
                  <input
                    name="passcode"
                    type="password"
                    maxLength={200}
                    autoComplete="new-password"
                    required
                  />
                </Field>
              </EquipmentForm>
            </details>
          )}
        </Section>
      )}
    </>
  );
}

function ResolveForm({
  booking,
  copy,
  today,
  ...common
}: Common & { booking: Board["reservations"][number]; today: string }) {
  const [action, setAction] = useState(
    booking.status === "reserved" ? "cancel" : "return",
  );
  return (
    <div className={styles.resolve}>
      <strong>
        {booking.name} · {booking.starts_on} → {booking.ends_on}
        {booking.status === "picked_up" && booking.ends_on < today
          ? ` · ${copy.overdue}`
          : ""}
      </strong>
      <EquipmentForm
        {...common}
        copy={copy}
        kind="resolve"
        submit={copy.resolve}
      >
        <Hidden name="id" value={booking.id!} />
        <Field label={copy.action}>
          <select
            name="action"
            value={action}
            onChange={(e) => setAction(e.target.value)}
          >
            {booking.status === "reserved" ? (
              <option value="cancel">{copy.cancel}</option>
            ) : (
              <>
                <option value="return">{copy.takeBack}</option>
                <option value="lost">{copy.lost}</option>
              </>
            )}
          </select>
        </Field>
        {action === "return" && (
          <YesNo copy={copy} label={copy.hasCable} name="has_cable" />
        )}
        <Field label={copy.reason}>
          <input name="reason" required maxLength={1000} />
        </Field>
      </EquipmentForm>
    </div>
  );
}
