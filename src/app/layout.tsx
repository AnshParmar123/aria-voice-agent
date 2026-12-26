import type { Metadata } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import "./globals.css";

const brand = Bricolage_Grotesque({ variable: "--font-brand", subsets: ["latin"], axes: ["opsz", "wdth"] });

export const metadata: Metadata = {
  title: "Aria · Aura Skincare Voice Support",
  description: "AI voice support agent with a manager control panel",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${brand.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {/* Slow iridescent "serum on glass" background */}
        <div aria-hidden className="night-bg">
          <span className="sheen s1" />
          <span className="sheen s2" />
          <span className="sheen s3" />
          <span className="grain" />
        </div>
        {children}
      </body>
    </html>
  );
}
