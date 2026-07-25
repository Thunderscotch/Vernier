/* eslint-disable @typescript-eslint/no-explicit-any */
// Map Prisma rows back into the exact shapes the platform client already expects.

function omitNull<T extends Record<string, any>>(o: T): T {
  const out: any = {};
  for (const k in o) if (o[k] !== null && o[k] !== undefined) out[k] = o[k];
  return out;
}

export function charToClient(c: any) {
  return omitNull({
    id: c.id,
    n: c.n,
    sheet: c.sheet,
    viewId: c.viewId,
    viewLocalN: c.viewLocalN,
    type: c.type,
    pre: c.pre,
    nom: c.nom,
    sym: c.sym,
    tp: c.tp,
    tm: c.tm,
    suf: c.suf,
    unit: c.unit,
    conf: c.conf,
    st: c.st,
    box: [c.boxX, c.boxY, c.boxW, c.boxH],
    bal: [c.balX, c.balY],
    zone: c.zone,
    raw: c.raw,
    disp: c.disp,
    manual: c.manual,
  });
}

export function docToClient(d: any) {
  const realCount = d._count?.chars ?? 0;
  const ch = realCount > 0 ? String(realCount) : d.charCount > 0 ? String(d.charCount) : "—";
  return {
    id: d.id,
    no: d.drgNo,
    t: d.title,
    v: d.vendor,
    sh: String(d.sheets),
    ch,
    st: d.status,
    stTxt: d.statusText,
    rev: d.reviewer ?? "—",
    up: d.updatedLabel ?? "",
    live: d.live,
  };
}

export function rgxToClient(r: any) {
  return { id: r.id, doc: r.doc, zone: r.zone, type: r.type, val: r.val, conf: r.conf, st: r.st };
}

export function jobToClient(j: any) {
  return { id: j.id, doc: j.doc, vendor: j.vendor, stage: j.stage, pct: j.pct };
}

export function histToClient(h: any) {
  return {
    id: h.id,
    file: h.file,
    tpl: h.tpl,
    doc: h.doc,
    by: h.by,
    at: h.at,
    size: h.size,
    url: h.path ? `/api/exports/${h.id}/download` : undefined,
  };
}
