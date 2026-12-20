"use client";
import AreaAlerts from "@/components/AreaAlerts";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, Fragment } from "react";
import PetCard from "@/components/PetCard";
import dynamic from "next/dynamic";
const HeroMap = dynamic(() => import("@/components/HeroMap"), { ssr: false, loading: () => <div className="hm-map skeleton" /> });
import SetupNotice from "@/components/SetupNotice";
import { isConfigured, listPosts, subscribePosts } from "@/lib/supabase";
import { AREAS, FUR, areaName, postBreed, speciesGroup, furName, isSample } from "@/lib/data";
import { t } from "@/lib/i18n";
import { distanceKm } from "@/lib/match";

// แยกกลุ่มสัตว์สำหรับปุ่มกรอง: กระต่าย/นก มาจากชนิด "อื่นๆ" ที่พิมพ์ชื่อสัตว์ไว้
export default function FeedPage() {
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState("all");
  const [species, setSpecies] = useState("all");
  const [area, setArea] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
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

  // ตำแหน่งของผู้ใช้ (กด "ใกล้ฉัน" ครั้งเดียว จำไว้ในเครื่อง) ใช้บอกระยะทางและเรียงจากใกล้ไปไกล
  const [me, setMe] = useState(null);
  const [locBusy, setLocBusy] = useState(false);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem("tamha-me") || "null"); if (v?.lat) setMe(v); } catch {} }, []);
  const findMe = () => {
    if (me) { setMe(null); try { localStorage.removeItem("tamha-me"); } catch {} return; }
    if (!navigator.geolocation) return;
    setLocBusy(true);
    navigator.geolocation.getCurrentPosition(
      (g) => { const v = { lat: g.coords.latitude, lng: g.coords.longitude }; setMe(v); setLocBusy(false); try { localStorage.setItem("tamha-me", JSON.stringify(v)); } catch {} },
      () => setLocBusy(false),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
  };

  const shown = useMemo(() => {
    if (!posts) return [];
    const s = q.trim().toLowerCase();
    return posts.filter(
      (p) =>
        (status === "all" || p.status === status) &&
        (species === "all" || speciesGroup(p) === species) &&
        (area === "all" || p.area === area) &&
        (!s || [p.name, p.description, areaName(p.area), furName(p.fur), FUR[p.fur]?.[0], p.contact_name, p.species_other, postBreed(p), p.breed, t("species." + p.species), p.species, FUR[p.fur]?.[0], furName(p.fur)].join(" ").toLowerCase().includes(s))
    ).map((p) => (me ? { ...p, _km: distanceKm(me, p) } : p))
     .sort((a, b) => (me ? (a._km ?? 1e9) - (b._km ?? 1e9) : 0));
  }, [posts, status, species, area, q, me]);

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

  const SP_ICON = {
    all: <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6" cy="10" r="2.1" /><circle cx="10" cy="5.8" r="2.1" /><circle cx="14" cy="5.8" r="2.1" /><circle cx="18" cy="10" r="2.1" /><path d="M12 11c-3 0-6 4-6 6.5C6 19 7 20 8.5 20c1.3 0 2.2-.8 3.5-.8s2.2.8 3.5.8c1.5 0 2.5-1 2.5-2.5C18 15 15 11 12 11Z" /></svg>,
    dog: <img src="/chips/dog.png" alt="" width="34" height="34" />,
    cat: <img src="/chips/cat.png" alt="" width="34" height="34" />,
    rabbit: <img src="/chips/rabbit.png" alt="" width="34" height="34" />,
    bird: <img src="/chips/bird.png" alt="" width="34" height="34" />,
    other: <img src="/chips/other.png" alt="" width="34" height="34" />,
  };
  const spChip = (value, label) => (
    <button key={value} type="button" className={`h-chip sp-${value}`} aria-pressed={species === value} onClick={() => setSpecies(value)}>
      <span className="h-chip-ico" aria-hidden="true">{SP_ICON[value]}</span>{label}
    </button>
  );

  return (
    <>
      <form className="h-search" role="search" onSubmit={goResults}>
        <div className="x-input">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <input id="q" type="search" placeholder={t("search_ph")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search_aria")} />
        </div>
        <button type="submit" className="x-go">{t("btn_search")}</button>
      </form>

      <section className="h-banner">
        <svg className="h-sea" viewBox="0 0 1200 300" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 150 C 180 120 260 70 420 96 S 640 170 760 140 S 980 60 1200 110 V300 H0Z" fill="#9ed3f3" />
          <path d="M0 200 C 200 175 360 220 560 196 S 900 170 1200 205 V300 H0Z" fill="#5fb3e6" />
          <path d="M0 250 C 240 232 420 262 640 246 S 1000 236 1200 256 V300 H0Z" fill="#3f98d8" />
        </svg>
        <img className="h-island" src="/phuket-island.svg" alt="" width="600" height="630" />
        <img className="h-art" src="/hero-art.webp" alt="" width="560" height="554" />
        <div className="h-text">
          <h1 className="h-title">{t("hero_tag2").split(" ").map((w, i) => <Fragment key={i}><span className="h-w">{w}</span>{" "}</Fragment>)}</h1>
          {!posts ? <p className="h-stat">{t("loading")}</p> : counts.real ? (
            <ul className="h-nums">
              <li className={counts.lost ? undefined : "zero"}><b>{counts.lost}</b><span>{t("status.lost")}</span></li>
              <li className={counts.found ? undefined : "zero"}><b>{counts.found}</b><span>{t("status.found")}</span></li>
              <li className={counts.home ? undefined : "zero"}><b>{counts.home}</b><span>{t("status.home")}</span></li>
            </ul>
          ) : <p className="h-stat">{t(posts.length ? "hb_none_real" : "hb_none")}</p>}
        </div>
        <div className="h-cta">
          <b>{t("cta_head")}</b>
          <Link href="/new?type=lost" className="h-btn lost">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            {t("cta_lost_t")}
          </Link>
          <Link href="/new?type=found" className="h-btn found">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="10" r="2.1" /><circle cx="10" cy="5.8" r="2.1" /><circle cx="14" cy="5.8" r="2.1" /><circle cx="18" cy="10" r="2.1" /><path d="M12 11c-3 0-6 4-6 6.5C6 19 7 20 8.5 20c1.3 0 2.2-.8 3.5-.8s2.2.8 3.5.8c1.5 0 2.5-1 2.5-2.5C18 15 15 11 12 11Z" /></svg>
            {t("cta_found_t")}
          </Link>
        </div>
      </section>

      <div className="h-alerts"><AreaAlerts /></div>

      <div className="h-filters">
        <div className="h-chips">
          {spChip("all", t("all"))}
          {spChip("dog", t("species.dog"))}
          {spChip("cat", t("species.cat"))}
          {spChip("rabbit", t("sp_rabbit"))}
          {spChip("bird", t("sp_bird"))}
          {spChip("other", t("sp_other_more"))}
        </div>
        <button type="button" className="h-filter-btn" aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
          {t("filters")}{(area !== "all" || status !== "all") ? " •" : ""}
        </button>
        <div className={`h-selects${showFilters ? " open" : ""}`}>
          {sel(area, setArea, [["all", t("all_areas")], ...Object.keys(AREAS).map((k) => [k, areaName(k)])], t("all_areas"))}
          {sel(status, setStatus, [
            ["all", t("all_status")],
            ["lost", `${t("status.lost")}${posts ? " " + counts.all.lost : ""}`],
            ["found", `${t("status.found")}${posts ? " " + counts.all.found : ""}`],
            ["home", `${t("status.home")}${posts ? " " + counts.all.home : ""}`],
          ], t("all_status"))}
        </div>
      </div>

      <div className="h-main">
      <section className="x-latest" aria-labelledby="board-title">
        <div className="x-latest-head">
          <h2 id="board-title">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="10" r="2.1" /><circle cx="10" cy="5.8" r="2.1" /><circle cx="14" cy="5.8" r="2.1" /><circle cx="18" cy="10" r="2.1" /><path d="M12 11c-3 0-6 4-6 6.5C6 19 7 20 8.5 20c1.3 0 2.2-.8 3.5-.8s2.2.8 3.5.8c1.5 0 2.5-1 2.5-2.5C18 15 15 11 12 11Z" /></svg>
            {t("latest")}
          </h2>
          <span className="x-head-r">
            <button type="button" className={`near-btn${me ? " on" : ""}`} onClick={findMe} disabled={locBusy} aria-pressed={!!me}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="7" /></svg>
              {locBusy ? t("near_finding") : me ? t("near_on") : t("near_me")}
            </button>
            <span className="meta">{posts ? t("n_posts", { n: shown.length }) : t("loading")}</span>
          </span>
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
      <aside className="h-side">
        <div className="x-panel x-map" aria-label={t("feed_aria")}>
          <div className="x-map-head">
            <span>
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" /></svg>
              {t("map_title_h")}
            </span>
            <Link href="/map">{t("open_full_map")}</Link>
          </div>
          <HeroMap posts={posts} />
          <div className="hb-legend"><span><i className="lost" />{t("status.lost")}</span><span><i className="found" />{t("status.found")}</span><span><i className="ring" />{t("legend_new")}</span></div>
        </div>
      </aside>
      </div>

      <ul className="h-trust">
        <li><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5Zm-1.2 14.2-3.5-3.5 1.4-1.4 2.1 2.1 4.8-4.8 1.4 1.4Z" /></svg>{t("trust_1")}</li>
        <li><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM9 13c-3.3 0-7 1.7-7 4v3h14v-3c0-2.3-3.7-4-7-4Zm7 0c-.5 0-1 0-1.5.1 1.5.9 2.5 2.2 2.5 3.9v3h5v-3c0-2.2-3-4-6-4Z" /></svg>{t("trust_2")}</li>
        <li><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11Z" /></svg>{t("trust_3")}</li>
      </ul>
    </>
  );
}
