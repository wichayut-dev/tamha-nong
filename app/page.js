"use client";
import AreaAlerts from "@/components/AreaAlerts";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import PetCard from "@/components/PetCard";
import dynamic from "next/dynamic";
const HeroMap = dynamic(() => import("@/components/HeroMap"), { ssr: false, loading: () => <div className="hm-map skeleton" /> });
import SetupNotice from "@/components/SetupNotice";
import { isConfigured, listPosts, subscribePosts } from "@/lib/supabase";
import { AREAS, FUR, areaName, breedName, furName, isSample } from "@/lib/data";
import { t } from "@/lib/i18n";

export default function FeedPage() {
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState("all");
  const [species, setSpecies] = useState("all");
  const [area, setArea] = useState("all");
  const [q, setQ] = useState("");

  const load = useCallback(() => {
    listPosts().then((d) => { setPosts(d); setError(null); }).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!isConfigured) return;
    load();
    const off = subscribePosts(load); // ประกาศใหม่ขึ้นเองโดยไม่ต้องรีเฟรช
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => { off(); window.removeEventListener("focus", onFocus); };
  }, [load]);

  // นับเฉพาะประกาศจริง (ไม่นับประกาศตัวอย่าง)
  const counts = useMemo(() => {
    const c = { lost: 0, found: 0, home: 0, real: 0 };
    const all = { lost: 0, found: 0, home: 0 };
    (posts ?? []).forEach((p) => {
      all[p.status] = (all[p.status] ?? 0) + 1;
      if (isSample(p)) return;
      c.real++; c[p.status] = (c[p.status] ?? 0) + 1;
    });
    c.all = all;
    return c;
  }, [posts]);

  const shown = useMemo(() => {
    if (!posts) return [];
    const s = q.trim().toLowerCase();
    return posts.filter(
      (p) =>
        (status === "all" || p.status === status) &&
        (species === "all" || p.species === species) &&
        (area === "all" || p.area === area) &&
        (!s || [p.name, p.description, areaName(p.area), furName(p.fur), FUR[p.fur]?.[0], p.contact_name, p.species_other, breedName(p.species, p.breed), p.breed].join(" ").toLowerCase().includes(s))
    );
  }, [posts, status, species, area, q]);

  if (!isConfigured) return <SetupNotice />;

  const sel = (value, set, opts, label) => (
    <label className="x-select">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => set(e.target.value)} aria-label={label}>
        {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
  const sp = (value, label, icon) => (
    <button type="button" className="x-pill" aria-pressed={species === value} onClick={() => setSpecies(species === value ? "all" : value)}>
      {icon}{label}
    </button>
  );
  const goResults = (e) => { e.preventDefault(); document.getElementById("board-title")?.scrollIntoView({ behavior: "smooth", block: "start" }); };

  return (
    <>
      <section className="x-hero">
        <img className="x-hero-art" src="/hero-art.webp" alt="" width="560" height="554" />
        <div className="x-hero-text">
          <h1 className="x-title">ตามหาน้อง<span>{t("brand_sub")}</span></h1>
          <p className="x-tag">{t("hero_tag")}</p>
          <p className="x-stat">
            {!posts ? t("loading") : counts.real
              ? t("hb_stat", { lost: counts.lost, found: counts.found, home: counts.home })
              : t(posts.length ? "hb_none_real" : "hb_none")}
          </p>
        </div>
        <div className="x-cta">
          <Link href="/new?type=lost" className="x-cta-card lost">
            <svg className="x-cta-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1Z" /><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12" strokeLinecap="round" /></svg>
            <b>{t("cta_lost_t")}</b>
            <span className="x-cta-d">{t("hb_lost_d")}</span>
            <span className="x-cta-btn">{t("cta_lost_btn")}</span>
          </Link>
          <Link href="/new?type=found" className="x-cta-card found">
            <svg className="x-cta-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" /><circle cx="10" cy="12" r=".9" fill="currentColor" /><circle cx="14" cy="12" r=".9" fill="currentColor" /><circle cx="12" cy="14.6" r="1.3" fill="currentColor" /></svg>
            <b>{t("cta_found_t")}</b>
            <span className="x-cta-d">{t("hb_found_d")}</span>
            <span className="x-cta-btn">{t("cta_found_btn")}</span>
          </Link>
        </div>
      </section>

      <section className="x-tools">
        <div className="x-panel x-search">
          <div className="x-tabs" role="list">
            <span className="x-tab on" role="listitem">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
              {t("tab_search")}
            </span>
            <Link href="/map" className="x-tab" role="listitem">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z" /><circle cx="12" cy="10" r="2.2" /></svg>
              {t("nav_map")}
            </Link>
          </div>
          <form className="x-query" role="search" onSubmit={goResults}>
            <div className="x-input">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
              <input id="q" type="search" placeholder={t("search_ph")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search_aria")} />
            </div>
            <button type="submit" className="x-go">{t("btn_search")}</button>
          </form>
          <div className="x-filters">
            {sel(area, setArea, [["all", t("all_areas")], ...Object.keys(AREAS).map((k) => [k, areaName(k)])], t("all_areas"))}
            {sp("dog", t("species.dog"), <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="10" r="2" /><circle cx="10" cy="6" r="2" /><circle cx="14" cy="6" r="2" /><circle cx="18" cy="10" r="2" /><path d="M12 11c-3 0-6 4-6 6.5C6 19 7 20 8.5 20c1.3 0 2.2-.8 3.5-.8s2.2.8 3.5.8c1.5 0 2.5-1 2.5-2.5C18 15 15 11 12 11Z" /></svg>)}
            {sp("cat", t("species.cat"), <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 4l4 4h8l4-4v9a8 8 0 0 1-16 0Z" /></svg>)}
            {sp("other", t("species.other"), null)}
            {sel(status, setStatus, [
              ["all", t("all_status")],
              ["lost", `${t("status.lost")}${posts ? " " + counts.all.lost : ""}`],
              ["found", `${t("status.found")}${posts ? " " + counts.all.found : ""}`],
              ["home", `${t("status.home")}${posts ? " " + counts.all.home : ""}`],
            ], t("all_status"))}
          </div>
          <AreaAlerts />
        </div>
        <aside className="x-panel x-map" aria-label={t("feed_aria")}>
          <div className="x-map-head">
            <span>{t("map_teaser")}</span>
            <Link href="/map">{t("open_full_map")}</Link>
          </div>
          <HeroMap posts={posts} />
          <div className="hb-legend"><span><i className="lost" />{t("status.lost")}</span><span><i className="found" />{t("status.found")}</span><span><i className="ring" />{t("legend_new")}</span></div>
        </aside>
      </section>

      <section className="x-latest" aria-labelledby="board-title">
        <div className="x-latest-head">
          <h2 id="board-title">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="10" r="2.1" /><circle cx="10" cy="5.8" r="2.1" /><circle cx="14" cy="5.8" r="2.1" /><circle cx="18" cy="10" r="2.1" /><path d="M12 11c-3 0-6 4-6 6.5C6 19 7 20 8.5 20c1.3 0 2.2-.8 3.5-.8s2.2.8 3.5.8c1.5 0 2.5-1 2.5-2.5C18 15 15 11 12 11Z" /></svg>
            {t("latest")}
          </h2>
          <span className="meta">{posts ? t("n_posts", { n: shown.length }) : t("loading")}</span>
        </div>

        {error && <div className="notice error">{t("load_fail", { e: error })} <button className="btn small" onClick={load}>{t("retry")}</button></div>}

        {!posts && !error ? (
          <div className="x-grid">{Array.from({ length: 4 }, (_, i) => <div className="skeleton x-skel" key={i} />)}</div>
        ) : posts && shown.length ? (
          <div className="x-grid">{shown.map((p) => <PetCard key={p.id} post={p} />)}</div>
        ) : posts ? (
          <div className="empty x-empty">
            {posts.length ? <>{t("no_match")}<br />{t("no_match2")}</> : <>{t("no_posts")}<br /><Link href="/new" className="x-go" style={{ marginTop: 14, display: "inline-flex" }}>{t("first_post")}</Link></>}
          </div>
        ) : null}
      </section>
    </>
  );
}
