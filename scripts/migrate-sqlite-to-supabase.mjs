// One-time data migration: copies every real row out of the old SQLite
// dev.db (via the still-installed Prisma client) into the live Supabase
// Postgres project (via supabaseAdmin). Prisma's ids were cuid strings;
// the Postgres schema's id columns are real `uuid` (gen_random_uuid()) —
// old ids can't be inserted as literal uuid values, so every row's own id
// is dropped and Postgres mints a fresh one. Any column elsewhere that
// pointed at that old id (a real FK) is remapped to the new uuid via an
// in-memory oldId->newId map, built in FK dependency order so a child
// table's remap always has its parent's map already populated. Tables with
// zero rows in the source are skipped entirely (nothing to remap for them).
//
// Run once with `npx tsx scripts/migrate-sqlite-to-supabase.mjs`, then
// verify counts before removing Prisma.
import { PrismaClient } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

config();

const prisma = new PrismaClient();
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

// Date -> ISO string, everything else passes through unchanged.
const clean = (row) => JSON.parse(JSON.stringify(row));

// Batch insert for tables where nothing downstream needs to remap the new
// id (their own `id` is dropped, Postgres mints one, no map is kept).
async function copyDropId(table, rows, remap = (r) => r) {
  if (rows.length === 0) {
    console.log(`${table}: 0 rows, skipped`);
    return;
  }
  const payload = rows.map((r) => {
    const { id: _id, ...rest } = remap(clean(r));
    return rest;
  });
  const { error } = await supabase.from(table).insert(payload);
  if (error) throw new Error(`${table}: ${error.message}`);
  console.log(`${table}: migrated ${rows.length} rows`);
}

// One-row-at-a-time insert for tables whose new id must be captured (some
// other real-data table's FK points at it) — avoids relying on bulk
// INSERT...RETURNING preserving input order.
async function copyBuildIdMap(table, rows, remap = (r) => r) {
  const map = new Map();
  for (const r of rows) {
    const { id: oldId, ...rest } = remap(clean(r));
    const { data, error } = await supabase.from(table).insert(rest).select("id").single();
    if (error) throw new Error(`${table}(${oldId}): ${error.message}`);
    map.set(oldId, data.id);
  }
  console.log(`${table}: migrated ${rows.length} rows`);
  return map;
}

async function main() {
  // Upsert-on-key (not insert) so a partial/re-run of this script is always
  // safe — key is Setting's own real text PK, not a dropped cuid.
  const settings = await prisma.setting.findMany();
  if (settings.length) {
    const { error } = await supabase.from("Setting").upsert(settings.map(clean), { onConflict: "key" });
    if (error) throw new Error(`Setting: ${error.message}`);
    console.log(`Setting: migrated ${settings.length} rows`);
  } else {
    console.log("Setting: 0 rows, skipped");
  }

  // No FK dependencies, nothing downstream references their id.
  await copyDropId("ModelVersion", await prisma.modelVersion.findMany());
  await copyDropId("AnalyticsEvent", await prisma.analyticsEvent.findMany());
  await copyDropId("AuditEvent", await prisma.auditEvent.findMany());
  await copyDropId("ReviewExtra", await prisma.reviewExtra.findMany());
  await copyDropId("StripeEvent", await prisma.stripeEvent.findMany()); // real Stripe event id, not a cuid — kept as-is if ever non-empty
  await copyDropId("CreditPack", await prisma.creditPack.findMany());
  await copyDropId("TeamMember", await prisma.teamMember.findMany());

  // No required FKs of their own; nothing in the source data references them.
  await copyDropId("Project", await prisma.project.findMany());
  await copyDropId("Organization", await prisma.organization.findMany());
  await copyDropId("Account", await prisma.account.findMany());
  await copyDropId("DeviceClaim", await prisma.deviceClaim.findMany());
  await copyDropId("ApiKey", await prisma.apiKey.findMany());
  await copyDropId("CreditBalance", await prisma.creditBalance.findMany());
  await copyDropId("CreditTransaction", await prisma.creditTransaction.findMany());

  // Document.id is referenced by DocumentPage/Characteristic/DrawingView/
  // OcrCache/DrawingTable/Job/ExportRecord below — capture the remap.
  const docIdMap = await copyBuildIdMap("Document", await prisma.document.findMany());
  const remapDoc = (r) => ({ ...r, documentId: r.documentId ? docIdMap.get(r.documentId) : r.documentId });

  // DrawingView.id is referenced by Characteristic.viewId below.
  const viewIdMap = await copyBuildIdMap("DrawingView", await prisma.drawingView.findMany(), remapDoc);

  await copyDropId("DocumentPage", await prisma.documentPage.findMany(), remapDoc);
  await copyDropId("OcrCache", await prisma.ocrCache.findMany(), remapDoc);
  await copyDropId("DrawingTable", await prisma.drawingTable.findMany(), remapDoc);
  await copyDropId("Job", await prisma.job.findMany(), remapDoc);
  await copyDropId("ExportRecord", await prisma.exportRecord.findMany(), remapDoc);

  // Characteristic.id is referenced by Correction.characteristicId below.
  const charIdMap = await copyBuildIdMap("Characteristic", await prisma.characteristic.findMany(), (r) => ({
    ...remapDoc(r),
    viewId: r.viewId ? viewIdMap.get(r.viewId) : r.viewId,
  }));

  await copyDropId("Correction", await prisma.correction.findMany(), (r) => ({ ...r, characteristicId: charIdMap.get(r.characteristicId) }));

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
