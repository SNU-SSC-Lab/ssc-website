"use client";

// State by name, held above the parts that show it. A part that goes away and comes back finds its own again, and an answer
// that arrives in between is not lost.

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type Update<T> = T | ((was: T) => T);
type Store = { values: Record<string, unknown>; set: (name: string, update: (was: unknown) => unknown) => void };
const Kept = createContext<Store | null>(null);

export function KeepState({ children }: { children: ReactNode }) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const set = useCallback<Store["set"]>((name, update) => setValues((was) => ({ ...was, [name]: update(was[name]) })), []);
  return <Kept value={{ values, set }}>{children}</Kept>;
}

/** Like useState, for a part inside KeepState. One name always goes with one type. */
export function useKept<T>(name: string, initial: T) {
  const store = useContext(Kept);
  if (!store) throw new Error("useKept needs KeepState around it");
  const { values, set } = store;
  const read = (value: unknown) => (value === undefined ? initial : value as T);
  const setKept = (update: Update<T>) => set(name, (was) => (typeof update === "function" ? (update as (was: T) => T)(read(was)) : update));
  return [read(values[name]), setKept] as const;
}
