"use client";
import { usePathname, useParams, useRouter } from "next/navigation";
import Vernier from "./Vernier";

// Vernier is a big class component with no router hooks of its own (class
// components can't call hooks) — this is the thin function-component seam
// that turns the URL into the `screen`/`docId`/`navigate` props it reads.
// Lives in a persistent layout (src/app/app/layout.tsx), not per-page, so
// Vernier is mounted ONCE for the whole /app subtree — a fresh mount per
// route would wipe activeDoc/chars/zoom/undo on every navigation.
function screenFromPath(pathname: string): string {
  if (pathname === "/app" || pathname === "/app/") return "dashboard";
  const seg = pathname.replace(/^\/app\/?/, "").split("/")[0];
  if (seg === "doc") return "workspace";
  return ["documents", "review", "exports", "projects", "settings"].includes(seg) ? seg : "dashboard";
}

export default function VernierBridge() {
  const pathname = usePathname();
  const params = useParams();
  const router = useRouter();
  const screen = screenFromPath(pathname);
  const docId = typeof params?.id === "string" ? params.id : undefined;
  return <Vernier screen={screen} docId={docId} navigate={(href) => router.push(href, { scroll: false })} />;
}
