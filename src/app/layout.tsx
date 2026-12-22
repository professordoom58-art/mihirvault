import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MihirVault — Cloud Excel & Pivot Finder",
  description:
    "Drop .xlsx workbooks with intact Pivot Tables and Power Queries, and access or export them as XLSX or CSV from any PC.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
