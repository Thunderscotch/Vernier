import VernierBridge from "@/components/VernierBridge";

// Hosts one persistent Vernier instance for every /app/* route. The actual
// route pages (page.tsx, documents/page.tsx, doc/[id]/page.tsx, ...) render
// nothing themselves — they exist only so the URL segment resolves; this
// layout's bridge reads the URL and renders the right screen.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <VernierBridge />
      {children}
    </>
  );
}
