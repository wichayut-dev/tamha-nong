"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "./Notifications";
import { LangSwitch } from "./LangProvider";
import { t } from "@/lib/i18n";

// โลโก้ตัวการ์ตูนคนส่องกล้องตามหาน้อง (ไฟล์ public/logo-mark.png)
export function Logo({ size = 44 }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="logo-mark" src="/logo-mark.png" alt="" aria-hidden="true" height={size} width={Math.round(size * 0.92)} style={{ height: size, width: "auto" }} />
  );
}

export default function Header() {
  const path = usePathname();
  const isAdmin = path.startsWith("/admin");
  const cur = (href) => (path === href ? "page" : undefined);
  return (
    <header className="top">
      <div className="wrap">
        <Link href="/" className="brand">
          <Logo size={48} />
          <div className="wordmark">
            <h1>ตามหา<em>น้อง</em></h1>
            <small>{t("brand_sub")}</small>
          </div>
        </Link>
        {isAdmin ? (
          <span className="admin-tag">{t("admin_tag")}</span>
        ) : (
          <nav className="nav" aria-label={t("nav_main")}>
            <Link href="/" aria-current={cur("/")}>
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3 3 10.5V21h6v-6h6v6h6V10.5Z" /></svg>
              {t("nav_posts")}
            </Link>
            <Link href="/map" aria-current={cur("/map")}>
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" /></svg>
              {t("nav_map")}
            </Link>
            <Link href="/new" className="cta">{t("nav_new")}</Link>
          </nav>
        )}
        {!isAdmin && <LangSwitch />}
        {!isAdmin && <Bell />}
      </div>
    </header>
  );
}
