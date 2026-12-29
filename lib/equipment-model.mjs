// Presentation only. Booking, pickup and extension rules live in the database.
export { readDay } from "./records-model.mjs";

export function addDays(day, amount) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}
export const daysFrom = (day, count) =>
  Array.from({ length: count }, (_, n) => addDays(day, n));

/** @param {{status:string,pickup_refusal?:string|null}} reservation @param {string|null} refusal */
export function equipmentActions(reservation, refusal = null) {
  if (reservation.status === "reserved")
    return reservation.pickup_refusal === null
      ? ["pickup", "cancel"]
      : ["cancel"];
  if (reservation.status === "picked_up")
    return refusal === "has_overdue" ? ["return"] : ["extend", "return"];
  return [];
}

/** Never send a locker value in HTML, RSC data or an ordinary refresh. */
export function publicEquipment(answer) {
  return {
    ...answer,
    my_reservations: answer.my_reservations.map(
      ({ locker, ...reservation }) => ({
        ...reservation,
        locker_available: locker !== null && locker !== undefined,
      }),
    ),
  };
}

export function readLockerInput(location, passcode) {
  if (location.includes("\0") || passcode.includes("\0")) return null;
  return { location, passcode }; // The DB normalizes and validates the values.
}
