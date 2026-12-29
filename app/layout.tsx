import type { Metadata } from "next";
import { connection } from "next/server";
import { getCompany, textOn } from "@/lib/company";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const { name } = await getCompany();
  return { title: { default: name, template: `%s | ${name}` } };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection(); // branding comes from the database, so never bake it in at build time
  const { accent } = await getCompany();
  return (
    <html lang="en" style={{ "--accent": accent, "--on-accent": textOn(accent) } as React.CSSProperties}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
