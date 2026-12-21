"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell } from "./Notifications";
import { LangSwitch } from "./LangProvider";
import { t } from "@/lib/i18n";
import ThemeToggle from "./ThemeToggle";

// โลโก้ตัวการ์ตูนคนส่องกล้องตามหาน้อง (ไฟล์ public/logo-mark.png)
export function Logo({ size = 44 }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="logo-mark" src="/logo-mark.png" alt="" aria-hidden="true" height={size} width={Math.round(size * 0.92)} style={{ height: size, width: "auto" }} />
  );
}

const I = {
  home: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3 3 10.5V21h6v-6h6v6h6V10.5Z" /></svg>,
  map: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" /></svg>,
  lost: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
  found: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11Z" /></svg>,
};

// ถ้าอยู่หน้าลงประกาศอยู่แล้ว ลิงก์จะไม่โหลดหน้าใหม่ จึงบอกหน้าฟอร์มให้สลับประเภทเอง
const pickType = (type) => { try { window.dispatchEvent(new CustomEvent("tamha:post-type", { detail: type })); } catch {} };

export default function Header() {
  const path = usePathname();
  const router = useRouter();
  const [hq, setHq] = useState("");
  const submitSearch = (e) => {
    e.preventDefault();
    const v = hq.trim();
    try { window.dispatchEvent(new CustomEvent("tamha:search", { detail: v })); } catch {}
    if (path !== "/") router.push(v ? `/?q=${encodeURIComponent(v)}` : "/");
    else document.getElementById("board-title")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const isAdmin = path.startsWith("/admin");
  const cur = (href) => (path === href ? "page" : undefined);
  // ไฮไลต์เมนูแจ้งหาย/แจ้งพบตามประเภทที่กำลังกรอกอยู่ในหน้าลงประกาศ
  const [ptype, setPtype] = useState(null);
  useEffect(() => {
    if (path !== "/new") return setPtype(null);
    setPtype(new URLSearchParams(window.location.search).get("type") === "found" ? "found" : "lost");
    const on = (e) => setPtype(e.detail);
    window.addEventListener("tamha:post-type", on);
    return () => window.removeEventListener("tamha:post-type", on);
  }, [path]);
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
            <Link href="/" aria-current={cur("/")}>{I.home}{t("nav_posts")}</Link>
            <Link href="/map" aria-current={cur("/map")}>{I.map}{t("nav_map")}</Link>
            <Link href="/new?type=lost" className="nav-lost" aria-current={ptype === "lost" ? "page" : undefined} onClick={() => pickType("lost")}>{I.lost}{t("cta_lost_t")}</Link>
            <Link href="/new?type=found" className="nav-found" aria-current={ptype === "found" ? "page" : undefined} onClick={() => pickType("found")}>{I.found}{t("cta_found_t")}</Link>
          </nav>
        )}
        {!isAdmin && (
          <form className="top-search" role="search" onSubmit={submitSearch}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
            <input type="search" value={hq} onChange={(e) => setHq(e.target.value)} placeholder={t("search_ph")} aria-label={t("search_aria")} />
          </form>
        )}
        {!isAdmin && <div className="top-tools"><ThemeToggle /><LangSwitch /><Bell /></div>}
        {!isAdmin && (
          <div className="side-card" aria-hidden="true">
            <b>{t("side_card")}</b>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/hero-art.webp" alt="" width="140" height="138" />
          </div>
        )}
      </div>
    </header>
  );
}
