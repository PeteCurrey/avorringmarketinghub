import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const workSans = localFont({
  src: "./fonts/work-sans-latin.woff2",
  weight: "200 300",
  variable: "--font-work-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Avorria Marketing",
    template: "%s | Avorria Marketing",
  },
  description: "Private marketing hub for Avorria Performance.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB" className={workSans.variable}>
      <body className="desk flex min-h-screen flex-col">{children}</body>
    </html>
  );
}
