// หน้าผู้ดูแล: ห้าม Google/เครื่องมือค้นหาเก็บ ห้ามแชร์ตัวอย่างลิงก์
export const metadata = {
  title: "เข้าสู่ระบบ",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
  // เพิ่มไปหน้าจอโฮมจากหน้านี้ ให้เปิดมาที่หน้าผู้ดูแลเลย (แยกจากแอปหลัก)
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: "แอดมินตามหาน้อง", statusBarStyle: "default" },
};
export default function AdminLayout({ children }) { return children; }
