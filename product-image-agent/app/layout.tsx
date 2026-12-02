import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "映物 · 商品图 Agent",
  description: "上传一张商品图，让灵感成为下一张好图。",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
