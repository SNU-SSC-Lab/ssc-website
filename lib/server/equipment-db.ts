import "server-only";
import { byteaHex, rpc } from "@/lib/server/db";
import { publicEquipment } from "@/lib/equipment-model.mjs";

export type EquipmentResult = { result: string };
export type Locker = { location: string; passcode: string };
export type Loan = {
  id: string;
  item_id: number;
  starts_on: string;
  ends_on: string;
  status: string;
  pickup_until: string | null;
  pickup_refusal: string | null;
  locker_available: boolean;
};
export type Booking = {
  id: string | null;
  starts_on: string;
  ends_on: string;
  status: string | null;
  mine: boolean;
  name: string | null;
};
export type Board = {
  id: number;
  model: string;
  case_label: string;
  has_cable: boolean;
  condition: string;
  refusal: string | null;
  note: string | null;
  asset_code: string | null;
  updated_at: string | null;
  reservations: Booking[];
};
export type EquipmentAnswer = {
  result: string;
  today: string;
  refusal: string | null;
  my_reservations: Loan[];
  items: Board[];
};
type RawAnswer = Omit<EquipmentAnswer, "my_reservations"> & {
  my_reservations: (Omit<Loan, "locker_available"> & {
    locker: Locker | null;
  })[];
};

async function rawEquipment(hash: Buffer): Promise<RawAnswer> {
  return rpc("web_equipment", {
    p_token_hash: byteaHex(hash),
    p_from: "0001-01-01",
    p_to: "9999-12-31",
  });
}
export async function webEquipment(hash: Buffer): Promise<EquipmentAnswer> {
  return publicEquipment(await rawEquipment(hash));
}
/** A fresh DB decision, for this session's own reservation only. Never cached. */
export async function equipmentLocker(
  hash: Buffer,
  id: string,
): Promise<Locker | null> {
  return (
    (await rawEquipment(hash)).my_reservations.find((r) => r.id === id)
      ?.locker ?? null
  );
}
export function equipmentWrite(
  hash: Buffer,
  name: string,
  args: Record<string, unknown>,
): Promise<EquipmentResult> {
  return rpc(name, { p_token_hash: byteaHex(hash), ...args });
}
