import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const DEMO_PW = bcrypt.hashSync("vernier1234", 10);

// The 16 SPW-2214-A characteristics — same data the platform shipped with.
const CHARS = [
  { n: 1, sheet: 1, type: "DIA", pre: "Ø", nom: "120.0", sym: "±", tp: "0.5", tm: "0.5", unit: "mm", conf: 0.99, st: "verified", box: [244, 283, 116, 24], bal: [222, 258], zone: "B2" },
  { n: 2, sheet: 1, type: "DIA", pre: "Ø", nom: "95.0", sym: "±", tp: "0.2", tm: "0.2", suf: " B.C.", unit: "mm", conf: 0.98, st: "verified", box: [492, 296, 142, 24], bal: [658, 302], zone: "B3" },
  { n: 3, sheet: 1, type: "DIA", pre: "6× Ø", nom: "9.0", sym: "+/-", tp: "0.2", tm: "0", unit: "mm", conf: 0.97, st: "verified", box: [540, 508, 132, 24], bal: [694, 514], zone: "C3" },
  { n: 4, sheet: 1, type: "DIA", pre: "Ø", nom: "45.0", sym: "lim", tp: "0.025", tm: "0", suf: " H7", unit: "mm", conf: 0.86, st: "auto", box: [218, 537, 96, 24], bal: [198, 515], zone: "C1" },
  { n: 5, sheet: 1, type: "ANG", nom: "60.0", sym: "±", tp: "0.5", tm: "0.5", suf: "°", unit: "deg", conf: 0.91, st: "auto", box: [420, 559, 110, 24], bal: [550, 586], zone: "C2" },
  { n: 6, sheet: 1, type: "LIN", nom: "18.0", sym: "±", tp: "0.1", tm: "0.1", unit: "mm", conf: 0.99, st: "verified", box: [960, 267, 88, 24], bal: [1072, 258], zone: "B5" },
  { n: 7, sheet: 1, type: "LIN", nom: "32.0", sym: "±", tp: "0.3", tm: "0.3", unit: "mm", conf: 0.96, st: "edited", box: [988, 591, 90, 24], bal: [1100, 582], zone: "C5" },
  { n: 8, sheet: 1, type: "DIA", pre: "Ø", nom: "70.0", sym: "±", tp: "0.2", tm: "0.2", unit: "mm", conf: 0.98, st: "auto", box: [1052, 330, 106, 24], bal: [1182, 340], zone: "B5" },
  { n: 9, sheet: 1, type: "CHM", nom: "1.0", sym: "none", suf: " × 45°", unit: "mm", conf: 0.83, st: "auto", box: [1052, 408, 88, 24], bal: [1164, 418], zone: "B5" },
  { n: 10, sheet: 1, type: "RAD", pre: "R", nom: "5.0", sym: "none", unit: "mm", conf: 0.97, st: "auto", box: [1006, 526, 58, 24], bal: [1086, 534], zone: "C5" },
  { n: 11, sheet: 1, type: "SRF", pre: "Ra ", nom: "1.6", sym: "none", raw: "Ra 16", unit: "", conf: 0.74, st: "auto", box: [920, 372, 54, 26], bal: [898, 352], zone: "B5" },
  { n: 12, sheet: 1, type: "THD", pre: "2× M", nom: "8", sym: "none", suf: "×1.25 - 6H", unit: "mm", conf: 0.93, st: "auto", box: [556, 382, 156, 24], bal: [734, 390], zone: "B3" },
  { n: 13, sheet: 1, type: "GDT", disp: "⌖ Ø0.2 Ⓜ A B", raw: "⌖ Ø0.2 A B", sym: "fcf", unit: "", conf: 0.72, st: "auto", box: [540, 536, 152, 26], bal: [716, 568], zone: "C3" },
  { n: 14, sheet: 2, type: "LIN", nom: "2.5", sym: "+/-", tp: "0.1", tm: "0", unit: "mm", conf: 0.96, st: "auto", box: [650, 349, 100, 22], bal: [630, 326], zone: "B3" },
  { n: 15, sheet: 2, type: "LIN", nom: "1.15", sym: "±", tp: "0.05", tm: "0.05", unit: "mm", conf: 0.82, st: "auto", box: [820, 388, 100, 22], bal: [942, 396], zone: "B4" },
  { n: 16, sheet: 2, type: "RAD", pre: "R", nom: "0.3", sym: "none", suf: " MAX", unit: "mm", conf: 0.95, st: "auto", box: [556, 439, 86, 22], bal: [536, 418], zone: "C3" },
];

async function main() {
  // idempotent reset
  await prisma.correction.deleteMany();
  await prisma.characteristic.deleteMany();
  await prisma.job.deleteMany();
  await prisma.exportRecord.deleteMany();
  await prisma.reviewExtra.deleteMany();
  await prisma.document.deleteMany();
  await prisma.project.deleteMany();
  await prisma.teamMember.deleteMany();
  await prisma.setting.deleteMany();
  await prisma.modelVersion.deleteMany();
  await prisma.auditEvent.deleteMany();
  await prisma.analyticsEvent.deleteMany();

  await prisma.teamMember.createMany({
    data: [
      { initials: "AI", name: "Ananya Iyer", role: "QC ENGINEER", color: "#2456A6", email: "ananya@vernier.dev", passwordHash: DEMO_PW },
      { initials: "MK", name: "Mihir Kulkarni", role: "REVIEWER", color: "#5A6672", email: "mihir@vernier.dev", passwordHash: DEMO_PW },
      { initials: "RS", name: "Rohan Sharma", role: "ADMIN", color: "#10161B", email: "rohan@vernier.dev", passwordHash: DEMO_PW },
    ],
  });

  // The single demo document. `live: true` marks it as the seeded demo — it is hidden
  // from the dashboard/documents once the user uploads a real drawing (live: false).
  const spw = await prisma.document.create({
    data: {
      drgNo: "SPW-2214-A", title: "Bearing Housing Flange", vendor: "Shakti Precision Works", revision: "REV C",
      sheets: 2, status: "review", statusText: "NEEDS REVIEW · 7", reviewer: "A. Iyer", updatedLabel: "2 min ago", live: true,
    },
  });

  await prisma.characteristic.createMany({
    data: CHARS.map((c) => ({
      documentId: spw.id, n: c.n, sheet: c.sheet, type: c.type, pre: c.pre ?? null, nom: c.nom ?? null, sym: c.sym,
      tp: c.tp ?? null, tm: c.tm ?? null, suf: c.suf ?? null, unit: c.unit, conf: c.conf, st: c.st,
      boxX: c.box[0], boxY: c.box[1], boxW: c.box[2], boxH: c.box[3], balX: c.bal[0], balY: c.bal[1],
      zone: c.zone, raw: c.raw ?? null, disp: c.disp ?? null, manual: false,
    })),
  });

  // No filler documents, review-queue rows, jobs, or exports are seeded. The customer
  // dashboard + documents page start with only the one demo doc; real uploads populate
  // jobs/exports/reviews. (Admin/ops seed below is a separate surface — kept intact.)

  await prisma.setting.createMany({
    data: [
      { key: "theme", value: "light" },
      { key: "numberingScheme", value: "raster" },
      { key: "balloonShape", value: "circle" },
      { key: "balloonSize", value: "M" },
    ],
  });

  await prisma.modelVersion.createMany({
    data: [
      { name: "Nemotron OCR v2", stage: "Read", version: "v2.1", license: "COMMERCIAL", status: "prod", rollout: 100, recall: 0.981 },
      { name: "Grammar Parser", stage: "Parse", version: "v1.3", license: "COMMERCIAL", status: "prod", rollout: 100, recall: 0.99 },
      { name: "Nemotron-Detector", stage: "Locate", version: "v1.0", license: "COMMERCIAL", status: "staged", rollout: 25, recall: 0.948 },
      { name: "LocateAnything-3B", stage: "Locate", version: "v0.9-eval", license: "RESEARCH", status: "eval", rollout: 0, recall: 0.962 },
    ],
  });

  await prisma.auditEvent.createMany({
    data: [
      { actor: "R. Sharma", action: "MODEL_PROMOTE", target: "Nemotron OCR v2 · v2.1", detail: "rollout 25% → 100%", createdAt: new Date("2026-07-04T09:12:00Z") },
      { actor: "A. Iyer", action: "VERIFY_OVERRIDE", target: "SPW-2214-A", detail: "7 characteristics auto-verified", createdAt: new Date("2026-07-04T14:31:00Z") },
      { actor: "system", action: "JOB_FAILED", target: "HSG-317", detail: "SHEET 2 < 150 DPI", createdAt: new Date("2026-07-05T03:20:00Z") },
      { actor: "M. Kulkarni", action: "EXPORT", target: "VLV-88-C", detail: "Ballooned PDF", createdAt: new Date("2026-07-02T16:41:00Z") },
    ],
  });

  // seed a small activation funnel so the ops dashboard isn't empty
  const funnel: { type: string }[] = [];
  const add = (t: string, n: number) => { for (let i = 0; i < n; i++) funnel.push({ type: t }); };
  add("app_open", 42);
  add("upload_started", 28);
  add("extraction_complete", 26);
  add("verify", 121);
  add("export", 19);
  await prisma.analyticsEvent.createMany({ data: funnel.map((f) => ({ ...f, userInitials: "AI" })) });

  console.log("Seed complete: 1 demo doc (SPW-2214-A) + chars + team + settings + ops(models/audit/funnel).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
