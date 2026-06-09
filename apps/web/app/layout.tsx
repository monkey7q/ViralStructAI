import type { Metadata } from "next";
import "../styles/globals.css";
import "tdesign-react/es/style/index.css";

export const metadata: Metadata = {
  title: "AttentionCut",
  description: "AttentionCut 结构迁移比赛工作台",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
