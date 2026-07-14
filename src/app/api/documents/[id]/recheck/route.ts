/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { charToClient } from "@/lib/serialize";
import { recognizePlaced } from "@/lib/ocr/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Re-run recognition on an already-uploaded drawing (its stored image).
//   mode "missed" — add ONLY callouts not already ballooned (dedup by box
//                   centre), keeping every existing balloon and its number.
//   mode "full"   — drop the machine-detected balloons and re-detect from
//                   scratch, keeping verified + manual balloons, then renumber
//                   in reading order.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const mode: "missed" | "full" = body.mode === "full" ? "full" : "missed";

  const doc = await prisma.document.findUnique({ where: { id } });
  if (!doc?.imagePath) return NextResponse.json({ error: "no image to recheck" }, { status: 400 });

  let placed;
  try {
    placed = await recognizePlaced(doc.imagePath);
  } catch (e) {
    return NextResponse.json({ error: "recognition failed: " + String(e).slice(0, 120) }, { status: 500 });
  }

  if (mode === "full") {
    // Clear machine-detected balloons; keep verified + manual/edited ones.
    await prisma.characteristic.deleteMany({ where: { documentId: id, st: "auto", manual: false } });
  }

  const survivors = await prisma.characteristic.findMany({ where: { documentId: id } });
  const centers = survivors.map((c) => ({ x: c.boxX + c.boxW / 2, y: c.boxY + c.boxH / 2 }));
  const near = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by) < 34;

  // Only add callouts whose box centre isn't already covered by a survivor.
  const fresh = placed.filter((x) => {
    const cx = x.boxX + x.boxW / 2,
      cy = x.boxY + x.boxH / 2;
    return !centers.some((s) => near(cx, cy, s.x, s.y));
  });

  let n = survivors.reduce((m, c) => Math.max(m, c.n), 0);
  if (fresh.length) {
    await prisma.characteristic.createMany({
      data: fresh.map((x) => ({
        documentId: id,
        n: (n += 1),
        sheet: 1,
        type: x.p.type,
        pre: x.p.pre ?? null,
        nom: x.p.nom ?? null,
        sym: x.p.sym,
        tp: x.p.tp ?? null,
        tm: x.p.tm ?? null,
        suf: x.p.suf ?? null,
        unit: x.p.unit,
        conf: x.conf,
        st: "auto",
        boxX: x.boxX,
        boxY: x.boxY,
        boxW: x.boxW,
        boxH: x.boxH,
        balX: x.balX,
        balY: x.balY,
        zone: "—",
        raw: x.p.raw ?? null,
        disp: x.p.disp ?? null,
        manual: false,
      })),
    });
  }

  // Full re-detect renumbers everything in reading order; missed keeps numbers.
  if (mode === "full") {
    const all0 = await prisma.characteristic.findMany({ where: { documentId: id } });
    const ordered = [...all0].sort((a, b) => a.sheet - b.sheet || a.boxY - b.boxY || a.boxX - b.boxX);
    await prisma.$transaction(ordered.map((c, i) => prisma.characteristic.update({ where: { id: c.id }, data: { n: i + 1 } })));
  }

  const total = await prisma.characteristic.count({ where: { documentId: id } });
  const needs = await prisma.characteristic.count({ where: { documentId: id, st: "auto", conf: { lt: 0.95 } } });
  await prisma.document.update({
    where: { id },
    data: { charCount: total, status: "review", statusText: needs ? `NEEDS REVIEW · ${needs}` : `VERIFIED 0/${total}` },
  });

  const all = await prisma.characteristic.findMany({ where: { documentId: id }, orderBy: { n: "asc" } });
  return NextResponse.json({ added: fresh.length, mode, chars: all.map(charToClient) });
}
