"use client";
// สลับโหมดสว่าง/มืด จำไว้ในเบราว์เซอร์ ถ้ายังไม่เคยเลือกจะตามการตั้งค่าของเครื่อง
import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";

export const THEME_KEY = "tamha-theme";

export default function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(document.documentElement.dataset.theme === "dark"); }, []);
  const flip = () => {
    const next = !dark;
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try { localStorage.setItem(THEME_KEY, next ? "dark" : "light"); } catch {}
    setDark(next);
  };
  return (
    <button type="button" className="theme-btn" onClick={flip} aria-pressed={dark} aria-label={t(dark ? "theme_to_light" : "theme_to_dark")} title={t(dark ? "theme_to_light" : "theme_to_dark")}>
      {dark ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1Z" /></svg>
      )}
    </button>
  );
}
