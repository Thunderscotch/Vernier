import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Vernier — Workspace",
};

// Renders nothing — see src/app/app/layout.tsx's VernierBridge. The [id]
// segment is read by the bridge via useParams(), not passed as a prop here.
export default function WorkspacePage() {
  return null;
}
