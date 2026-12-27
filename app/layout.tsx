import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "BattiGayi — Live Jammu Power Outage & Accountability Map",
  description:
    "Crowdsourced live power outage tracker for Jammu with 1-hour auto-escalation to JPDCL and zero-friction official status updates.",
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
  openGraph: {
    title: "BattiGayi — Live Jammu Power Outage Map",
    description:
      "Report local power cuts with GPS, track 1-hour auto-escalation to JPDCL, and view live restoration updates across Jammu.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={jakarta.variable} suppressHydrationWarning>
      <body className="font-sans antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
