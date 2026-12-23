"use client";
// แถบ "กลับ" กับ "หน้าแรก" บนทุกหน้ายกเว้นหน้าแรก (เว็บที่ติดตั้งเป็นแอปไม่มีปุ่มย้อนกลับของเบราว์เซอร์)
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";

export default function PageNav() {
  const path = usePathname();
  const router = useRouter();
  const [canBack, setCanBack] = useState(false);
  useEffect(() => { setCanBack(window.history.length > 1); }, [path]);
  if (path === "/") return null;
  return (
    <nav className="page-nav no-print" aria-label={t("go_home")}>
      {canBack && (
        <button type="button" onClick={() => router.back()}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          {t("go_back")}
        </button>
      )}
      <Link href="/">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10v10h13V10" /><path d="M10 20v-5.5h4V20" /></svg>
        {t("go_home")}
      </Link>
    </nav>
  );
}
