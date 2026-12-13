import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Artha Pragya — Personal finance",
  description: "Track your transactions and understand your spending.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
