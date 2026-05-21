import type { Metadata } from "next";
import "../styles/globals.css";

export const metadata: Metadata = {
  title: "AttentionCut",
  description: "AttentionCut workspace bootstrap",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
