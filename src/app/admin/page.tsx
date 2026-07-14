import type { Metadata } from "next";
import AdminPortal from "@/components/AdminPortal";

export const metadata: Metadata = {
  title: "Vernier · Ops",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminPortal />;
}
