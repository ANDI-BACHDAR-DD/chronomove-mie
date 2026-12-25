import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const site = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
const description = "Hide most of a GPS track, bring it back with five methods, and measure the error: a mobility benchmark for Zurich and Yogyakarta. Opens GPX, CSV and Excel files, and phone records.";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "ChronoMove: what happens between two GPS points", template: "%s | ChronoMove" },
  description,
  openGraph: { type: "website", locale: "en_US", siteName: "ChronoMove", description },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
