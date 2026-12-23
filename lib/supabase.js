import { createClient } from "@supabase/supabase-js";
import { t } from "./i18n";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && key);
export const supabase = isConfigured ? createClient(url, key) : null;

// แปลง error จาก Supabase ให้อ่านง่ายขึ้น
function fail(error, what) {
  console.error(`[tamha-nong] ${what}:`, error);
  const msg = error?.message || String(error);
  if (/rate_limited/i.test(msg)) throw new Error(t("err_rate"));
  if (/edit_bad_text/i.test(msg)) throw new Error(t("err_bad_text"));
  if (/photo_url_safe|edit_invalid|area_valid|fur_valid|line_valid|check constraint/i.test(msg)) throw new Error(t("err_invalid"));
  if (/post not found/i.test(msg)) throw new Error(t("err_notfound"));
  if (/Failed to fetch|NetworkError/i.test(msg)) throw new Error(t("err_network"));
  if (/column .*(lat|lng).* sightings|sightings.*(lat|lng)/i.test(msg)) throw new Error("ฐานข้อมูลยังไม่อัปเดต: รันไฟล์ supabase/005_sighting_pins.sql ก่อน");
  if (/photo_required/.test(msg)) throw new Error(t("err_photo_req"));
  if (/fur_required/.test(msg)) throw new Error(t("err_fur_req"));
  if (/area_required/.test(msg)) throw new Error(t("err_area_req"));
  if (/create_post|function .* does not exist|species_other|happened_at|seen_at/i.test(msg)) throw new Error("ฐานข้อมูลยังไม่อัปเดต: รันไฟล์ supabase/UPDATE_ALL.sql ใน Supabase ก่อน");
  if (/row-level security|permission denied/i.test(msg)) throw new Error(t("err_perm"));
  if (/mime type|Payload too large|exceeded the maximum/i.test(msg)) throw new Error(t("err_image"));
  throw new Error(msg);
}

// ---------- สำหรับทุกคน ----------
export const EXPIRE_DAYS = 60; // ประกาศเก่ากว่านี้ไม่แสดงในหน้าเว็บ (admin ยังเห็น)
export async function listPosts() {
  const cutoff = new Date(Date.now() - EXPIRE_DAYS * 864e5).toISOString();
  const { data, error } = await supabase
    .from("posts")
    .select("*, sightings(count)")
    .gte("created_at", cutoff)
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) fail(error, "listPosts");
  return data;
}

export async function getPost(id) {
  const { data, error } = await supabase.from("posts").select("*, sightings(*)").eq("id", id).maybeSingle();
  if (error) fail(error, "getPost");
  if (data?.sightings) data.sightings.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return data;
}

export function subscribePosts(onChange) {
  let t;
  const fire = () => { clearTimeout(t); t = setTimeout(onChange, 300); };
  const ch = supabase
    .channel("live-" + Math.random().toString(36).slice(2))
    .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, fire)
    .on("postgres_changes", { event: "*", schema: "public", table: "sightings" }, fire)
    .subscribe();
  return () => { clearTimeout(t); supabase.removeChannel(ch); };
}

// อัปโหลดรูปเต็ม + รูปย่อ (ชื่อเดียวกันลงท้าย -t.jpg) ใช้ในการ์ดหน้าแรก ประหยัดเน็ตและโควตา
export async function uploadPhotoWithThumb(blob, thumbBlob) {
  const url = await uploadPhoto(blob);
  if (thumbBlob) {
    try {
      const path = url.split("/pet-photos/")[1].replace(/\.(jpg|png|webp)$/, "-t.jpg");
      await supabase.storage.from("pet-photos").upload(path, thumbBlob, { contentType: "image/jpeg" });
    } catch (e) { console.warn("[tamha-nong] thumb upload skipped:", e?.message || e); }
  }
  return url;
}

export async function uploadPhoto(blob) {
  const type = ["image/png", "image/webp"].includes(blob.type) ? blob.type : "image/jpeg";
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  const id = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2);
  const path = `${new Date().toISOString().slice(0, 10)}/${id}.${ext}`;
  const { error } = await supabase.storage.from("pet-photos").upload(path, blob, { contentType: type });
  if (error) fail(error, "uploadPhoto");
  return supabase.storage.from("pet-photos").getPublicUrl(path).data.publicUrl;
}

export async function createPost(p) {
  const args = {
    p_status: p.status, p_species: p.species, p_name: p.name, p_fur: p.fur, p_area: p.area,
    p_lat: p.lat, p_lng: p.lng, p_description: p.description, p_phone: p.phone,
    p_reward: p.reward, p_photo_url: p.photo_url, p_contact_name: p.contact_name, p_line_id: p.line_id, p_species_other: p.species_other ?? "", p_happened_at: p.happened_at ?? null,
  };
  // ฟังก์ชันใหม่ในฐานข้อมูลต้องได้รับ p_place_photo_url เสมอ (ไม่มีรูปก็ส่ง null)
  args.p_place_photo_url = p.place_photo_url || null;
  // ผลตรวจรูปจากเบราว์เซอร์ ฐานข้อมูลเป็นคนตัดสินว่าจะให้ขึ้นเลยหรือซ่อนรอผู้ดูแล
  if (p.photo_check) args.p_photo_check = p.photo_check;
  if (p.breed) args.p_breed = p.breed;
  const { data, error } = await supabase.rpc("create_post", args);
  if (error) fail(error, "createPost");
  if (!data?.[0]?.id) throw new Error(t("err_save"));
  return data[0]; // { id, edit_token, pending }
}

export async function addSighting(postId, area, note, photo_url, loc, seen_at, photo_check) {
  const row = { post_id: postId, area, note: note || null, photo_url: photo_url || null };
  if (photo_url && photo_check) row.photo_check = photo_check;
  if (seen_at) row.seen_at = seen_at;
  if (loc) { row.lat = loc.lat; row.lng = loc.lng; }
  const { error } = await supabase.from("sightings").insert(row);
  if (error) fail(error, "addSighting");
}

export async function reportPost(postId, reason) {
  const { error } = await supabase.from("reports").insert({ post_id: postId, reason });
  if (error) fail(error, "reportPost");
}

export async function markHome(id, token) {
  const { data, error } = await supabase.rpc("mark_home", { p_id: id, p_token: token });
  if (error) fail(error, "markHome");
  return data;
}

// แก้ได้เฉพาะข้อความและช่องทางติดต่อ รางวัล รูป จุดที่หาย แก้ไม่ได้ (SQL 025)
export async function editPost(id, token, f) {
  const { data, error } = await supabase.rpc("edit_post", {
    p_id: id, p_token: token, p_name: f.name, p_description: f.description,
    p_contact_name: f.contact_name, p_phone: f.phone, p_line_id: f.line_id,
  });
  if (error) fail(error, "editPost");
  return data;
}

export async function deletePost(id, token) {
  const { data, error } = await supabase.rpc("delete_post", { p_id: id, p_token: token });
  if (error) fail(error, "deletePost");
  return data;
}

// ---------- สำหรับ admin ----------
// รูปสถานที่จากเครื่องใหม่ที่รอตรวจ (SQL 023) ถ้ายังไม่ได้รันไฟล์นั้นจะได้รายการว่าง
export async function adminHeldPhotos() {
  const { data, error } = await supabase.rpc("admin_held_photos");
  return error ? {} : Object.fromEntries((data ?? []).map((r) => [r.post_id, r.url]));
}
export async function adminReviewPlace(id, ok) {
  const { data, error } = await supabase.rpc("admin_review_place", { p_id: id, p_ok: ok });
  if (error) fail(error, "adminReviewPlace");
  if (!data) throw new Error("ไม่มีสิทธิ์แก้ไข");
}
export async function adminListPosts() {
  const { data, error } = await supabase
    .from("posts")
    .select("*, sightings(*), reports(*)")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) fail(error, "adminListPosts");
  return data;
}

export async function adminUpdatePost(id, patch) {
  const { data, error } = await supabase.from("posts").update(patch).eq("id", id).select("id");
  if (error) fail(error, "adminUpdatePost");
  if (!data?.length) throw new Error("ไม่มีสิทธิ์แก้ไข (บัญชีนี้ยังไม่ใช่ admin)");
}

// ---------- ไฟล์รูป (ต้องรัน 024) ----------
// urls = ลิงก์รูปของประกาศที่เพิ่งลบ, ไม่ส่ง = รูปค้างทั้งหมด ฐานข้อมูลเป็นคนยืนยันว่าไม่มีประกาศไหนใช้แล้ว
export async function adminUnusedPhotos(urls = null) {
  const { data, error } = await supabase.rpc("admin_unused_photos", urls ? { p_urls: urls } : {});
  if (error) fail(error, "adminUnusedPhotos");
  return (data ?? []).map((r) => r.name);
}
export async function adminRemovePhotos(urls = null) {
  const names = await adminUnusedPhotos(urls);
  let n = 0;
  for (let i = 0; i < names.length; i += 100) {
    const { data, error } = await supabase.storage.from("pet-photos").remove(names.slice(i, i + 100));
    if (error) fail(error, "adminRemovePhotos");
    n += data?.length ?? 0;
  }
  if (names.length && !n) throw new Error("ลบไฟล์รูปไม่สำเร็จ");
  return n;
}
export const postPhotos = (p) => [p.photo_url, p.place_photo_url, p.held_place, ...(p.sightings ?? []).map((s) => s.photo_url)].filter(Boolean);

export async function adminDeletePost(id) {
  const { data, error } = await supabase.from("posts").delete().eq("id", id).select("id");
  if (error) fail(error, "adminDeletePost");
  if (!data?.length) throw new Error("ไม่มีสิทธิ์ลบ");
}

// ลบหลายประกาศตามรายการ id ที่ส่งมาเท่านั้น (ประกาศที่เพิ่งเข้ามาใหม่ระหว่างกดจะไม่โดน)
export async function adminDeletePosts(ids) {
  let n = 0;
  for (let i = 0; i < ids.length; i += 50) {
    const { data, error } = await supabase.from("posts").delete().in("id", ids.slice(i, i + 50)).select("id");
    if (error) fail(error, "adminDeletePosts");
    n += data?.length ?? 0;
  }
  if (!n) throw new Error("ลบไม่สำเร็จ ไม่มีสิทธิ์ลบ หรือประกาศถูกลบไปแล้ว");
  return n;
}

export async function adminDeleteSighting(id) {
  const { data, error } = await supabase.from("sightings").delete().eq("id", id).select("id");
  if (error) fail(error, "adminDeleteSighting");
  if (!data?.length) throw new Error("ไม่มีสิทธิ์ลบ");
}

export async function adminShowSighting(id) {
  const { data, error } = await supabase.from("sightings").update({ hidden: false }).eq("id", id).select("id");
  if (error) fail(error, "adminShowSighting");
  if (!data?.length) throw new Error("ไม่มีสิทธิ์แก้ไข");
}

export async function adminDeleteReport(id) {
  const { error } = await supabase.from("reports").delete().eq("id", id);
  if (error) fail(error, "adminDeleteReport");
}
