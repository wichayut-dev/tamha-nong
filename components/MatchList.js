"use client";
import { useEffect, useState } from "react";
import PetCard from "./PetCard";
import { findMatches, rankByLook } from "@/lib/match";
import { t } from "@/lib/i18n";

// แสดงประกาศฝั่งตรงข้ามที่น่าจะเป็นน้องตัวเดียวกัน (น้องหาย <-> เจอน้อง)
export default function MatchList({ post }) {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    let alive = true;
    if (!post || post.status === "home") return setRows([]);
    findMatches(post).then((r) => {
      if (!alive) return;
      setRows(r.slice(0, 4));
      rankByLook(post, r).then((x) => { if (alive) setRows(x); });
    });
    return () => { alive = false; };
  }, [post]);

  if (!rows.length) return null;
  return (
    <section className="panel matches">
      <h3>{t(post.status === "lost" ? "match_title_lost" : "match_title_found", { n: rows.length })}</h3>
      <p className="hint">{t("match_sub")}</p>
      <div className="match-grid">
        {rows.map(({ post: p, km }) => (
          <div className="match-item" key={p.id}>
            <PetCard post={p} />
            {km !== null && <span className="match-dist">{t("match_dist", { km: km < 1 ? km.toFixed(1) : Math.round(km) })}</span>}
          </div>
        ))}
      </div>
    </section>
  );
}
