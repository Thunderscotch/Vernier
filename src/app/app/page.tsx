import type { Metadata } from "next";
import Vernier from "@/components/Vernier";

export const metadata: Metadata = {
  title: "Vernier — Workspace",
};

export default function AppPage() {
  return <Vernier />;
}
