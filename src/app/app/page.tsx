import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Vernier — Dashboard",
};

// Renders nothing — the layout's VernierBridge draws the actual screen. This
// file exists only so /app itself resolves as a route.
export default function AppPage() {
  return null;
}
