import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifySession, COOKIE, isOps } from "@/lib/auth";

// Auth + authz gate. Public: /, /login, /api/auth/*, /api/v1/external/* (its own
// Bearer-token check in external-auth.ts is the sole gate), static assets.
// /app requires any authenticated user; /admin (page + api) requires an ops role.
// All other /api requires a session (blocks unauthenticated reads/writes).
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname === "/" || pathname.startsWith("/login") || pathname.startsWith("/api/auth") || pathname.startsWith("/api/v1/external")) {
    return NextResponse.next();
  }

  const session = await verifySession(req.cookies.get(COOKIE)?.value);
  const isApi = pathname.startsWith("/api");
  const isAdmin = pathname.startsWith("/admin") || pathname.startsWith("/api/admin");

  if (isApi) {
    if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    if (isAdmin && !isOps(session.role)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    return NextResponse.next();
  }

  // page routes
  if (!session) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (isAdmin && !isOps(session.role)) {
    const url = req.nextUrl.clone();
    url.pathname = "/app";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)"],
};
