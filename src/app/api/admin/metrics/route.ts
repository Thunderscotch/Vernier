import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const [
    { count: chars, error: charsError },
    { count: verified, error: verifiedError },
    { count: edited, error: editedError },
    { count: corrections, error: correctionsError },
    { data: docs, error: docsError },
  ] = await Promise.all([
    supabaseAdmin.from("Characteristic").select("*", { count: "exact", head: true }),
    supabaseAdmin.from("Characteristic").select("*", { count: "exact", head: true }).eq("st", "verified"),
    supabaseAdmin.from("Characteristic").select("*", { count: "exact", head: true }).eq("st", "edited"),
    supabaseAdmin.from("Correction").select("*", { count: "exact", head: true }),
    // Embedded-resource count instead of Prisma's `_count.select`.
    supabaseAdmin.from("Document").select("*, Characteristic(count)").order("createdAt", { ascending: true }),
  ]);
  if (charsError) throw charsError;
  if (verifiedError) throw verifiedError;
  if (editedError) throw editedError;
  if (correctionsError) throw correctionsError;
  if (docsError) throw docsError;

  const perDoc = await Promise.all(
    (docs || []).map(async (d) => {
      const docChars = ((d.Characteristic as { count: number }[] | null)?.[0]?.count ?? 0) as number;
      let docVerified = 0;
      if (docChars) {
        const { count, error } = await supabaseAdmin.from("Characteristic").select("*", { count: "exact", head: true }).eq("documentId", d.id).eq("st", "verified");
        if (error) throw error;
        docVerified = count ?? 0;
      }
      return { drgNo: d.drgNo, title: d.title, status: d.status, chars: docChars, verified: docVerified };
    }),
  );

  const { data: recallRow, error: recallError } = await supabaseAdmin.from("Setting").select("*").eq("key", "recall").maybeSingle();
  if (recallError) throw recallError;
  const recall = recallRow ? Number(recallRow.value) : 0.974;

  // No groupBy in PostgREST — pull the (small) type column and aggregate
  // client-side instead of inventing a new RPC/view for it.
  const { data: analyticsRows, error: analyticsError } = await supabaseAdmin.from("AnalyticsEvent").select("type");
  if (analyticsError) throw analyticsError;
  const funnel: Record<string, number> = {};
  for (const row of analyticsRows || []) funnel[row.type] = (funnel[row.type] || 0) + 1;

  const totalChars = chars ?? 0;
  const totalVerified = verified ?? 0;
  const totalEdited = edited ?? 0;
  const totalCorrections = corrections ?? 0;

  return NextResponse.json({
    chars: totalChars,
    verified: totalVerified,
    edited: totalEdited,
    needs: totalChars - totalVerified - totalEdited,
    corrections: totalCorrections,
    recall,
    correctionRate: totalChars ? totalCorrections / totalChars : 0,
    docs: perDoc,
    funnel,
  });
}
