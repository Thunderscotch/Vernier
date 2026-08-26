import { NextRequest, NextResponse } from "next/server";
import { verifySession, COOKIE } from "@/lib/auth";
import { getIdentity } from "@/lib/identity";

export const dynamic = "force-dynamic";

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
}

// One "who am I" endpoint for both identity kinds — staff (jose session)
// and self-serve customers (Supabase Auth session). Was staff-only, which
// meant a self-serve customer's own name/profile never rendered anywhere in
// the app (Vernier.tsx's userName/userInitials/userRole all fell back to
// hardcoded defaults, indistinguishable from a real bug from the user's
// side — because functionally it was one).
export async function GET(req: NextRequest) {
  const session = await verifySession(req.cookies.get(COOKIE)?.value);
  if (session) {
    return NextResponse.json({ name: session.name, role: session.role, initials: session.initials, forcePasswordReset: session.forcePasswordReset });
  }

  const res = new NextResponse();
  const identity = await getIdentity(req, res);
  if (identity.kind === "account") {
    const name = identity.account.name || identity.account.email;
    return NextResponse.json({ name, role: "Customer", initials: initialsOf(name), forcePasswordReset: false }, { headers: res.headers });
  }

  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}
