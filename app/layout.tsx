import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "./ui/site";
import "./globals.css";

export const metadata: Metadata = {
  title: "Steelman | The other side of your trade",
  description: "A source-linked trade premortem. Read the strongest recorded case against your side.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#content" className="skip-link">Skip to content</a>
        <SiteHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
