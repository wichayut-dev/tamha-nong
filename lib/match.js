// จับคู่ประกาศ "น้องหาย" กับ "เจอน้อง" ที่น่าจะเป็นตัวเดียวกัน
// เทียบชนิดสัตว์ พื้นที่/ระยะทาง สีขน และช่วงเวลา แล้วให้คะแนน ยิ่งมากยิ่งน่าจะใช่
import { supabase } from "./supabase";
import { eventAt } from "./data";

const DAY = 864e5;
export const MATCH_DAYS = 45;   // ห่างกันเกินนี้ถือว่าคนละเรื่อง
export const MATCH_KM = 12;     // ใกล้กว่านี้ถือว่าใกล้ ไกลกว่านี้ต้องมีสีขนและเวลาช่วยยืนยัน
const MIN_SCORE = 3;            // ต่ำกว่านี้ไม่ต้องเอามาแสดง จะได้ไม่รก

// ระยะทางระหว่างสองจุดเป็นกิโลเมตร (สูตร haversine)
export function distanceKm(a, b) {
  if (![a?.lat, a?.lng, b?.lat, b?.lng].every(Number.isFinite)) return null;
  const r = Math.PI / 180, R = 6371;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

const other = (s) => (s === "lost" ? "found" : s === "found" ? "lost" : null);
const norm = (s) => (s || "").trim().toLowerCase();

// คะแนนความน่าจะเป็นตัวเดียวกัน คืน null ถ้าไม่เข้าข่ายเลย
export function matchScore(post, cand) {
  if (!post || !cand || post.id === cand.id) return null;
  if (cand.hidden || cand.status !== other(post.status)) return null;
  if (cand.species !== post.species) return null;
  // สัตว์ชนิดอื่น ถ้าทั้งคู่ระบุชนิดไว้และไม่ตรงกัน (กระต่าย vs นก) ตัดทิ้ง
  if (post.species === "other" && norm(post.species_other) && norm(cand.species_other)
      && norm(post.species_other) !== norm(cand.species_other)) return null;

  const days = Math.abs(new Date(eventAt(cand)) - new Date(eventAt(post))) / DAY;
  if (!(days <= MATCH_DAYS)) return null;

  const km = distanceKm(post, cand);
  const sameArea = cand.area === post.area;
  const sameFur = cand.fur === post.fur;
  // คนที่เจอน้องมักอุ้มกลับบ้านก่อนค่อยโพสต์ หมุดจึงอาจอยู่คนละมุมเกาะกับจุดที่น้องหาย
  // ใกล้กันหรืออยู่พื้นที่เดียวกัน = นับเลย ส่วนที่ไกลกว่านั้นต้องสีขนตรงกันและเวลาใกล้กันด้วย
  const near = sameArea || (km !== null && km <= MATCH_KM);
  if (!near && !(sameFur && days <= 21)) return null;

  let score = 0;
  if (sameArea) score += 3;
  if (km !== null) score += km <= 2 ? 3 : km <= 5 ? 2 : km <= MATCH_KM ? 1 : 0;
  if (sameFur) score += 2;
  if (post.breed && cand.breed && post.breed === cand.breed && post.breed !== "unknown" && post.breed !== "mixed") score += 2;
  score += days <= 7 ? 2 : days <= 21 ? 1 : 0;
  return score >= MIN_SCORE ? { post: cand, score, km, days } : null;
}

// หาประกาศฝั่งตรงข้ามที่น่าจะเป็นน้องตัวเดียวกัน เรียงจากน่าจะใช่ที่สุด
export async function findMatches(post, limit = 4, pool = 12) {
  const want = other(post?.status);
  if (!supabase || !want) return [];
  const since = new Date(Date.now() - (MATCH_DAYS + 30) * DAY).toISOString();
  const { data, error } = await supabase
    .from("posts")
    .select("*, sightings(count)")
    .eq("status", want)
    .eq("species", post.species)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) { console.warn("[tamha-nong] findMatches:", error.message); return []; }
  return (data || [])
    .map((c) => matchScore(post, c))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || new Date(eventAt(b.post)) - new Date(eventAt(a.post)))
    .slice(0, Math.max(limit, pool));
}

// เรียงใหม่โดยดูรูปร่างหน้าตาจากรูปด้วย (โมเดลในเครื่อง) ตัวที่หน้าตาคล้ายกันขึ้นก่อน
// ตัวที่หน้าตาต่างกันชัด ๆ ตัดออก ถ้าโหลดโมเดลไม่ได้ก็ใช้ลำดับเดิม
export async function rankByLook(post, rows, limit = 4) {
  try {
    const { lookVector, lookSimilarity } = await import("./photo-check");
    const { thumbPhoto } = await import("./data");
    const base = await lookVector(thumbPhoto(post) || post.photo_url);
    if (!base) return rows.slice(0, limit);
    const out = [];
    for (const r of rows) {
      const sim = lookSimilarity(base, await lookVector(thumbPhoto(r.post) || r.post.photo_url));
      if (sim === null) { out.push({ ...r, look: null }); continue; }
      if (sim < 0.15) continue;   // หน้าตาคนละแบบ
      out.push({ ...r, look: sim, score: r.score + (sim >= 0.6 ? 4 : sim >= 0.4 ? 3 : sim >= 0.25 ? 1 : 0) });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, limit);
  } catch { return rows.slice(0, limit); }
}
