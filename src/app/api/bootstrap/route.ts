import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { charToClient, docToClient, jobToClient, histToClient } from "@/lib/serialize";

export const dynamic = "force-dynamic";

// Everything the platform needs on load, in the client's existing shapes.
//
// Demo takeover: real user uploads are `live:false`; the seeded demo is the single
// `live:true` doc. Once ANY real upload exists, the demo is hidden from the dashboard
// and documents list (view-filter, not deleted — it returns if all uploads go away).
export async function GET() {
  // "queued" = uploaded and analyzed, but the user never picked an extraction
  // method. Such a shell has no image and no characteristics, so it must not
  // count as a real upload: otherwise one abandoned drop hides the sample
  // drawing and becomes the primary doc, emptying the dashboard on first run.
  // organizationId: null — external-partner uploads (see Organization/ApiKey
  // models) must never surface as the internal team's primary doc/dashboard.
  const real = { live: false, status: { not: "queue" }, organizationId: null } as const;
  const uploadCount = await prisma.document.count({ where: real });
  const hasUploads = uploadCount > 0;

  // The primary doc drives the initial workspace + dashboard stats: the newest real
  // upload if the user has uploaded, otherwise the demo.
  const primaryDoc = hasUploads
    ? await prisma.document.findFirst({ where: real, orderBy: { createdAt: "desc" } })
    : await prisma.document.findFirst({ where: { live: true } });

  const [chars, docs, jobs, hist, team, settingsRows] = await Promise.all([
    primaryDoc
      ? prisma.characteristic.findMany({ where: { documentId: primaryDoc.id }, orderBy: { n: "asc" } })
      : Promise.resolve([]),
    prisma.document.findMany({
      // Queued shells stay listed even before any real upload exists, or an
      // abandoned drop would be invisible and unresumable.
      where: hasUploads ? { live: false, organizationId: null } : { OR: [{ live: true }, { status: "queue" }] },
      include: { _count: { select: { chars: true } } },
      orderBy: { createdAt: "asc" },
    }),
    // SEARCH: jobs are the OCR-cache warmer (see documents/[id]/ocr/route.ts),
    // not a real extraction — the dashboard's "IN PROGRESS" widget renders
    // `doc`/stage straight through, so one of these would show up as a
    // phantom LOCATE/READ/PARSE/BALLOON job. extract/route.ts already
    // excludes them for the same reason when reusing a running job.
    prisma.job.findMany({ where: { status: "running", NOT: { doc: { startsWith: "SEARCH:" } } }, orderBy: { createdAt: "asc" } }),
    prisma.exportRecord.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.teamMember.findMany(),
    prisma.setting.findMany(),
  ]);

  const settings: Record<string, string> = {};
  for (const s of settingsRows) settings[s.key] = s.value;

  return NextResponse.json({
    chars: chars.map(charToClient),
    rgx: [], // standalone review-queue seed removed; the queue is now the primary doc's low-confidence chars
    docs: docs.map(docToClient),
    jobs: jobs.map(jobToClient),
    hist: hist.map(histToClient),
    team: team.map((t) => ({ initials: t.initials, name: t.name, role: t.role, color: t.color })),
    settings,
    hasUploads,
    primaryDocId: primaryDoc?.id ?? null,
  });
}
