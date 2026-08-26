// Compact "DD.MM · HH:MM" display stamp — the app's one timestamp format,
// used everywhere a real Date needs to become a short label (export records,
// the documents list's "updated" column). Extracted 2026-08-20 from
// exports/route.ts's inline version (was duplicated once already, about to
// be duplicated a second time — one implementation instead of two/three).
export function formatStamp(d: Date): string {
  return ("0" + d.getDate()).slice(-2) + "." + ("0" + (d.getMonth() + 1)).slice(-2) + " · " + d.toTimeString().slice(0, 5);
}
