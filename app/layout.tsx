import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// เก็บไฟล์ฟอนต์ไว้ในโปรเจกต์ (variable font ไฟล์เดียว มีทั้งไทยและละติน น้ำหนัก 100–900)
// แทน next/font/google ที่ต้องโหลดจาก fonts.googleapis.com ตอน build/dev — เน็ตสะดุดเมื่อไหร่ทั้งเว็บกลายเป็นฟอนต์สำรอง
const notoSansThai = localFont({
  src: "./fonts/NotoSansThai-Variable.ttf",
  weight: "100 900",
  variable: "--font-noto-sans-thai",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CosMate",
  description: "CosMate application",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="th" className={notoSansThai.variable}>
      <body className="min-h-screen bg-white text-slate-900 font-body antialiased">
        {children}
      </body>
    </html>
  );
}
