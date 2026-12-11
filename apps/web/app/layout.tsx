import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import { Background } from "@/components/Background";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "DocChat · Ask your documents",
  description: "Upload your documents and get answers with sources.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={outfit.variable}>
      <body className="min-h-screen bg-canvas font-sans text-ink">
        <Background />
        <div className="relative z-10">{children}</div>
      </body>
    </html>
  );
}
