"use client";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import SetupNotice from "@/components/SetupNotice";
import { isConfigured, listPosts, subscribePosts } from "@/lib/supabase";
import { t } from "@/lib/i18n";

// Leaflet ใช้ window จึงต้องโหลดเฉพาะฝั่งเบราว์เซอร์
const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => <div className="map empty">{t("map_loading")}</div>,
});

export default function MapPage() {
  const [posts, setPosts] = useState([]);
  const [error, setError] = useState(null);
  const [view, setView] = useState("all");
  const shown = useMemo(() => posts.filter((p) => view === "all" || p.status === view), [posts, view]);

  useEffect(() => {
    if (!isConfigured) return;
    const load = () => listPosts().then(setPosts).catch((e) => setError(e.message));
    load();
    return subscribePosts(load);
  }, []);

  if (!isConfigured) return <SetupNotice />;

  return (
    <>
      <h2 className="page-title" style={{ marginBottom: 12 }}>{t("map_title")}</h2>
      {error && <div className="notice error">{t("load_fail", { e: error })}</div>}
      <div className="map-tabs" role="group" aria-label={t("all_status")}>
        {["all", "lost", "found", "home"].map((k) => (
          <button key={k} type="button" className={`map-tab ${k}`} aria-pressed={view === k} onClick={() => setView(k)}>
            {k !== "all" && <i aria-hidden="true" />}
            {k === "all" ? t("map_all") : t(`status.${k}`)}
            <b>{k === "all" ? posts.length : posts.filter((p) => p.status === k).length}</b>
          </button>
        ))}
      </div>
      <MapView posts={shown} view={view} />
      <p className="meta">{t("map_note")}</p>
    </>
  );
}
