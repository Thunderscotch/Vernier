import type { Metadata } from "next";
import LandingPage from "@/components/LandingPage";

export const metadata: Metadata = {
  title: "Vernier — From vendor drawing to verified inspection sheet in minutes",
  description:
    "Vernier reads the dimensions off an engineering drawing, balloons them, and lets a QC engineer verify a sheet in under 10 minutes — then exports the inspection report.",
};

export default function Page() {
  return <LandingPage />;
}
