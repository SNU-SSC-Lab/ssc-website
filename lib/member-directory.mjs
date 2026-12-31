/** The entries that have a name. A roster can hold a line whose name is still to come. */
export function namedMembers(entries) {
  return entries.filter(([name]) => name.trim() !== "");
}
