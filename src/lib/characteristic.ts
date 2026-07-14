/* eslint-disable @typescript-eslint/no-explicit-any */
// Canonical characteristic display helpers, shared by API routes + exporters.

export function disp(c: any): string {
  if (c.disp != null) return c.disp;
  let s = (c.pre || "") + (c.nom ?? "");
  if (c.sym === "±") s += " ±" + c.tp;
  else if (c.sym === "+/-") s += " +" + c.tp + "/-" + (c.tm || "0");
  return s + (c.suf || "");
}

// Nominal + prefix/suffix, without the tolerance (tol lives in its own columns).
export function nominal(c: any): string {
  if (c.disp != null) return c.disp;
  return (c.pre || "") + (c.nom ?? "") + (c.suf || "");
}
