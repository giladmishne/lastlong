import type { Metadata } from "next";
import SiteAnalytics from "../components/plan/SiteAnalytics";
import "./globals.css";

export const metadata: Metadata = {
  title: "Last Long — FIRE & Retirement Planning Calculator",
  description: "Detailed financial independence and retirement planning calculator with Monte Carlo simulation, tax modeling, and life event planning.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col">
        {children}
        <SiteAnalytics />
      </body>
    </html>
  );
}
