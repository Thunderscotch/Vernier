import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const models = await prisma.modelVersion.findMany({ orderBy: [{ stage: "asc" }, { createdAt: "desc" }] });
  return NextResponse.json(models);
}
