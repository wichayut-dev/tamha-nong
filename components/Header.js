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
            <Link href="/" aria-current={cur("/")}>{t("nav_posts")}</Link>
            <Link href="/map" aria-current={cur("/map")}>{t("nav_map")}</Link>
            <Link href="/new" className="cta">{t("nav_new")}</Link>
          </nav>
        )}
        {!isAdmin && <LangSwitch />}
        {!isAdmin && <Bell />}
      </div>
    </header>
  );
}
