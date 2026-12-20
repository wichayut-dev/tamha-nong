import { Mitr, IBM_Plex_Sans_Thai } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import TabBar from "@/components/TabBar";
import Footer from "@/components/Footer";
import NotificationsProvider from "@/components/Notifications";
import LangProvider from "@/components/LangProvider";

const display = Mitr({ subsets: ["thai", "latin"], weight: ["400", "500", "600"], variable: "--font-display" });
const body = IBM_Plex_Sans_Thai({ subsets: ["thai", "latin"], weight: ["400", "500", "600"], variable: "--font-body" });

const SITE = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata = {
  metadataBase: new URL(SITE),
  openGraph: { siteName: "ตามหาน้อง ภูเก็ต", locale: "th_TH", type: "website", images: [{ url: "/og-v3.png", width: 1200, height: 630, alt: "ตามหาน้อง ภูเก็ต" }] },
  title: { default: "ตามหาน้อง ภูเก็ต", template: "%s | ตามหาน้อง ภูเก็ต" },
  description: "รวมประกาศสัตว์เลี้ยงหายและพบในภูเก็ตไว้ที่เดียว พร้อมแผนที่ แจ้งได้ทันทีไม่ต้องสมัครสมาชิก",
  applicationName: "ตามหาน้อง",
  appleWebApp: { capable: true, title: "ตามหาน้อง", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef6fd" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1626" },
  ],
};

export default function RootLayout({ children }) {
  return (
    <html lang="th" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        {/* ตั้งโหมดสว่าง/มืดก่อนวาดหน้า กันหน้ากะพริบ */}
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("tamha-theme");if(t!=="dark"&&t!=="light")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){}` }} />
      </head>
      <body>
        <LangProvider>
          <NotificationsProvider>
            <Header />
            <main className="wrap">{children}</main>
            <Footer />
            <TabBar />
          </NotificationsProvider>
        </LangProvider>
      </body>
    </html>
  );
}
