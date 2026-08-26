import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { signSession, COOKIE } from "@/lib/auth";
import { rateLimit, clientKey } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ email: z.string().email(), password: z.string().min(1).max(200) });

export async function POST(req: NextRequest) {
  if (!rateLimit(clientKey(req, "login"), 8, 60_000)) {
    return NextResponse.json({ error: "too many attempts — wait a minute" }, { status: 429 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid credentials" }, { status: 400 });

  const { data: user, error } = await supabaseAdmin.from("TeamMember").select("*").eq("email", parsed.data.email).maybeSingle();
  if (error) throw error;
  if (!user || !user.passwordHash || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    return NextResponse.json({ error: "invalid email or password" }, { status: 401 });
  }

  const token = await signSession({ sub: user.id, name: user.name, role: user.role, initials: user.initials, forcePasswordReset: user.forcePasswordReset });
  const res = NextResponse.json({ name: user.name, role: user.role, initials: user.initials, forcePasswordReset: user.forcePasswordReset });
  res.cookies.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
