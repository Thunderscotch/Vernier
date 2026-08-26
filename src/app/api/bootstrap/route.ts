import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { charToClient, docToClient, jobToClient, histToClient } from "@/lib/serialize";
import { getIdentity, type Identity } from "@/lib/identity";

export const dynamic = "force-dynamic";

// Everything the platform needs on load, in the client's existing shapes.
//
// No demo takeover: a fresh account/team with zero uploads gets a genuine empty
// dashboard, not the seeded `live:true` sample document silently standing in as
// "their" primary doc. The sample document still exists and is still reachable —
// deliberately, via the "Use a sample drawing" onboarding button (`useSample()` in
// Vernier.tsx → `POST /api/uploads {sample:true}`) — this route just no longer
// treats it as an automatic substitute for a customer's own content.
export async function GET(req: NextRequest) {
  // A plain response used only to carry cookies getIdentity()'s Supabase
  // client may refresh — NextResponse.next() is middleware-only, not valid
  // in a route handler.
  const res = new NextResponse();
  const identity = await getIdentity(req, res);
  // Staff see everything EXCEPT external-partner (organizationId) and
  // self-serve (accountId) documents; a self-serve Account sees only its
  // own uploads. Symmetric with docScope()'s own two shapes.
  const isAccount = identity.kind === "account";
  const accountId = isAccount ? (identity as Extract<Identity, { kind: "account" }>).account.id : null;

  // "queued" = uploaded and analyzed, but the user never picked an extraction
  // method. Such a shell has no image and no characteristics, so it must not
  // count as a real upload: otherwise one abandoned drop hides the sample
  // drawing and becomes the primary doc, emptying the dashboard on first run.
  const uploadCountQuery = supabaseAdmin.from("Document").select("*", { count: "exact", head: true }).eq("live", false).neq("status", "queue");
  const { count: uploadCount, error: uploadCountError } = await (isAccount
    ? uploadCountQuery.eq("accountId", accountId!)
    : uploadCountQuery.is("organizationId", null).is("accountId", null));
  if (uploadCountError) throw uploadCountError;
  const hasUploads = (uploadCount ?? 0) > 0;

  // The primary doc drives the initial workspace + dashboard stats: the newest real
  // upload, or null when the user genuinely has none yet (empty state, not a demo
  // substitute).
  const primaryDocQuery = supabaseAdmin.from("Document").select("*").eq("live", false).neq("status", "queue");
  const { data: primaryDoc, error: primaryDocError } = hasUploads
    ? await (isAccount ? primaryDocQuery.eq("accountId", accountId!) : primaryDocQuery.is("organizationId", null).is("accountId", null))
        .order("createdAt", { ascending: false })
        .limit(1)
        .maybeSingle()
    : { data: null, error: null };
  if (primaryDocError) throw primaryDocError;

  const [
    { data: chars, error: charsError },
    { data: docs, error: docsError },
    { data: jobs, error: jobsError },
    { data: hist, error: histError },
    { data: team, error: teamError },
    { data: settingsRows, error: settingsError },
    { data: needsRows, error: needsError },
  ] = await Promise.all([
    primaryDoc
      ? supabaseAdmin.from("Characteristic").select("*").eq("documentId", primaryDoc.id).order("n", { ascending: true })
      : Promise.resolve({ data: [] as { documentId: string }[], error: null }),
    // Queued shells stay listed even before any real upload exists, or an
    // abandoned drop would be invisible and unresumable. Embedded-resource
    // count instead of Prisma's `_count.select` (same pattern as
    // admin/metrics/route.ts's `Document(count)` embed).
    //
    // Scoped to the caller's own account/team in both branches — no `live:true`
    // fallback here either: zero uploads means a genuinely empty list (plus any
    // of the caller's own abandoned "queue" shells), never the seeded sample.
    hasUploads
      ? (isAccount
          ? supabaseAdmin.from("Document").select("*, Characteristic(count)").eq("live", false).eq("accountId", accountId!)
          : supabaseAdmin.from("Document").select("*, Characteristic(count)").eq("live", false).is("organizationId", null).is("accountId", null)
        ).order("createdAt", { ascending: true })
      : (isAccount
          ? supabaseAdmin.from("Document").select("*, Characteristic(count)").eq("status", "queue").eq("accountId", accountId!)
          : supabaseAdmin.from("Document").select("*, Characteristic(count)").eq("status", "queue").is("accountId", null).is("organizationId", null)
        ).order("createdAt", { ascending: true }),
    // SEARCH: jobs are the OCR-cache warmer (see documents/[id]/ocr/route.ts),
    // not a real extraction — the dashboard's "IN PROGRESS" widget renders
    // `doc`/stage straight through, so one of these would show up as a
    // phantom LOCATE/READ/PARSE/BALLOON job. extract/route.ts already
    // excludes them for the same reason when reusing a running job.
    supabaseAdmin.from("Job").select("*").eq("status", "running").not("doc", "like", "SEARCH:%").order("createdAt", { ascending: true }),
    supabaseAdmin.from("ExportRecord").select("*").order("createdAt", { ascending: false }),
    supabaseAdmin.from("TeamMember").select("*"),
    supabaseAdmin.from("Setting").select("*"),
    // Real cross-document review queue: how many low-confidence characteristics
    // each document has, not just the one currently open in the workspace.
    // Same predicate as Vernier.tsx's needs(c) (st:"auto", conf<0.95). Backed
    // by a real read-only view (see needs_review_counts in
    // supabase/migrations/20260802000001_rpc_functions.sql) — PostgREST has
    // no groupBy equivalent, so this replaces Prisma's groupBy directly.
    supabaseAdmin.from("needs_review_counts").select("*"),
  ]);
  if (charsError) throw charsError;
  if (docsError) throw docsError;
  if (jobsError) throw jobsError;
  if (histError) throw histError;
  if (teamError) throw teamError;
  if (settingsError) throw settingsError;
  if (needsError) throw needsError;

  const settings: Record<string, string> = {};
  for (const s of settingsRows ?? []) settings[s.key] = s.value;
  const needsByDoc = new Map((needsRows ?? []).map((r) => [r.documentId, r.count]));

  return NextResponse.json(
    {
      chars: (chars ?? []).map(charToClient),
      rgx: [], // standalone review-queue seed removed; the queue is now the primary doc's low-confidence chars
      docs: (docs ?? []).map((d) =>
        docToClient({ ...d, _count: { chars: (d.Characteristic as { count: number }[] | null)?.[0]?.count ?? 0 }, needsReview: needsByDoc.get(d.id) || 0 })
      ),
      jobs: (jobs ?? []).map(jobToClient),
      hist: (hist ?? []).map(histToClient),
      team: (team ?? []).map((t) => ({ initials: t.initials, name: t.name, role: t.role, color: t.color })),
      settings,
      hasUploads,
      primaryDocId: primaryDoc?.id ?? null,
      // Minimal self-serve-customer signal for the client — lets Settings
      // show a "Manage subscription" link without a full staff-vs-customer
      // UI redesign (deferred, see AUTH_SUPABASE_PLAN.md).
      isAccount,
    },
    { headers: res.headers }
  );
}
