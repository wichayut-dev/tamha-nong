"use client";
import "leaflet/dist/leaflet.css";
import Tr from "./Tr";
import L from "leaflet";
import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import { t } from "@/lib/i18n";
import { PHUKET_CENTER, STATUS, areaName, gmapsUrl, petTitle, safePhoto, thumbPhoto } from "@/lib/data";

// หมุดเป็นรูปหน้าน้อง ขอบสีตามสถานะ สร้างด้วย DOM (ไม่ต่อสตริง HTML) ลิงก์รูปจึงแทรกโค้ดไม่ได้
function photoIcon(post) {
  const el = document.createElement("div");
  el.className = `pp ${post.status}`;
  const full = safePhoto(post.photo_url), thumb = thumbPhoto(post);
  if (thumb) {
    const img = document.createElement("img");
    img.alt = ""; img.referrerPolicy = "no-referrer"; img.draggable = false;
    img.onerror = () => { if (full && img.src !== new URL(full, location.href).href) img.src = full; else img.remove(); };
    img.src = thumb;
    const clip = document.createElement("span");
    clip.className = "pp-clip";
    clip.append(img);
    el.append(clip);
  }
  // ป้ายบอกสถานะเหนือรูป: หาย / เจอ / กลับบ้านแล้ว
  const tag = document.createElement("span");
  tag.className = "pp-tag";
  tag.textContent = t(post.status === "lost" ? "band_lost" : post.status === "found" ? "band_found" : "band_home");
  el.append(tag);
  return L.divIcon({ className: "pp-wrap", html: el, iconSize: [48, 56], iconAnchor: [24, 56], popupAnchor: [0, -68] });
}

// ซูมให้เห็นหมุดครบทุกตัว ตอนโหลดครั้งแรกและตอนเปลี่ยนตัวกรอง (ไม่ขยับเองตอนข้อมูลสดเข้ามา)
function FitPins({ posts, view }) {
  const map = useMap();
  const done = useRef(null);
  useEffect(() => {
    if (!posts.length || done.current === view) return;
    done.current = view;
    map.fitBounds(posts.map((p) => [p.lat, p.lng]), { paddingTopLeft: [60, 92], paddingBottomRight: [60, 30], maxZoom: 13 });
  }, [posts, view, map]);
  return null;
}

export default function MapView({ posts, view = "all" }) {
  const pins = useMemo(() => posts.filter((p) => p.lat && p.lng).map((p) => ({ p, icon: photoIcon(p) })), [posts]);
  const pts = useMemo(() => pins.map((x) => x.p), [pins]);
  return (
    <MapContainer center={PHUKET_CENTER} zoom={11} className="map" scrollWheelZoom>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitPins posts={pts} view={view} />
      {pins.map(({ p, icon }) => (
        <Marker key={p.id} position={[p.lat, p.lng]} icon={icon} title={petTitle(p)} alt={`${petTitle(p)} ${STATUS[p.status]}`} zIndexOffset={p.status === "home" ? -1000 : 0} riseOnHover>
          <Popup>
            <div className="popup">
              {safePhoto(p.photo_url) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={safePhoto(p.photo_url)} alt="" />
              )}
              <strong><Tr>{petTitle(p)}</Tr></strong><span className={`pop-st ${p.status}`}>{STATUS[p.status]}</span>
              <span>{areaName(p.area)}</span>
              <Link href={`/p/${p.id}`}>{t("view_post")}</Link>
              <a href={gmapsUrl(p.lat, p.lng)} target="_blank" rel="noopener noreferrer">{t("nav_gmaps")}</a>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
