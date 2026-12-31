import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { brand } from "@/config/brand";
import "./globals.css";

const instrument = localFont({
  src: "./fonts/instrument/latin.woff2",
  weight: "400 700",
  display: "swap",
  variable: "--type-instrument",
});

const newsreader = localFont({
  src: [
    { path: "./fonts/newsreader/latin.woff2", weight: "400 700", style: "normal" },
    { path: "./fonts/newsreader/italic-latin.woff2", weight: "400 700", style: "italic" },
  ],
  display: "swap",
  adjustFontFallback: "Times New Roman",
  variable: "--type-newsreader",
});

export const viewport: Viewport = { themeColor: "#ffffff" };

export const metadata: Metadata = {
  title: {
    default: brand.name,
    template: `%s — ${brand.name}`,
  },
  description: brand.descriptor,
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html data-scroll-behavior="smooth" className={`${instrument.variable} ${newsreader.variable}`} lang="en">
      {/* Extensions such as Grammarly can add body attributes before hydration. */}
      <body suppressHydrationWarning>
        <a className="skip-link" href="#main-content">Skip to main content</a>
        {children}
      </body>
    </html>
  );
}
