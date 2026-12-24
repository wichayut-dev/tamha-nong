// ข้อมูลคงที่ที่ใช้ทั้งแอป
import { getLang, locale, t } from "./i18n";

export const AREAS = {
  patong:  { n: "ป่าตอง", lat: 7.896, lng: 98.297 },
  karon:   { n: "กะรน", lat: 7.848, lng: 98.298 },
  kata:    { n: "กะตะ", lat: 7.820, lng: 98.302 },
  rawai:   { n: "ราไวย์", lat: 7.778, lng: 98.326 },
  chalong: { n: "ฉลอง", lat: 7.843, lng: 98.340 },
  wichit:  { n: "วิชิต", lat: 7.862, lng: 98.378 },
  town:    { n: "เมืองภูเก็ต", lat: 7.885, lng: 98.388 },
  rassada: { n: "รัษฎา", lat: 7.905, lng: 98.405 },
  kathu:   { n: "กะทู้", lat: 7.912, lng: 98.333 },
  cherng:  { n: "เชิงทะเล", lat: 7.995, lng: 98.302 },
  thalang: { n: "ถลาง", lat: 8.030, lng: 98.338 },
  maikhao: { n: "ไม้ขาว", lat: 8.130, lng: 98.305 },
};

export const FUR = {
  golden: ["สีน้ำตาลทอง", "#d9a35b"],
  orange: ["สีส้ม", "#e8893a"],
  grey:   ["สีเทา", "#9aa4a9"],
  black:  ["สีดำ", "#2b2b2b"],
  white:  ["สีขาว", "#f1ede4"],
  brown:  ["สีน้ำตาลเข้ม", "#86573a"],
  bw:     ["ขาว-ดำ", "#f1ede4"],
};

// ชื่อสี/ชนิด/สถานะ แปลตามภาษาที่เลือก (FUR[k][0] ยังเป็นภาษาไทย ใช้ในหน้าผู้ดูแล)
export const furName = (k) => (FUR[k] ? t(`fur.${k}`) : "");
export const speciesLabel = (k) => t(`species.${k}`);

const KNOWN_SPECIES = ["dog", "cat", "other"];
export function speciesName(p) {
  if (p.species === "other") return p.species_other || t("species_other_fallback");
  return KNOWN_SPECIES.includes(p.species) ? speciesLabel(p.species) : "";
}

export const STATUS = {
  get lost() { return t("status.lost"); },
  get found() { return t("status.found"); },
  get home() { return t("status.home"); },
};

export const PHUKET_CENTER = [7.95, 98.34];
export const PHUKET_BOUNDS = [[7.70, 98.20], [8.25, 98.50]];
export function inPhuket(lat, lng) {
  return lat >= 7.5 && lat <= 8.4 && lng >= 98.1 && lng <= 98.6;
}
// หาพื้นที่ที่ใกล้หมุดที่สุด ใช้ตั้งชื่อพื้นที่ให้อัตโนมัติ
export function nearestArea(lat, lng) {
  let best = "town", d = Infinity;
  for (const [k, a] of Object.entries(AREAS)) {
    const dd = (a.lat - lat) ** 2 + (a.lng - lng) ** 2;
    if (dd < d) { d = dd; best = k; }
  }
  return best;
}

export function areaName(key) {
  return AREAS[key] ? t(`area.${key}`) : key;
}

export function petTitle(p) {
  if (p.name) return p.name;
  const species = speciesName(p);
  const fur = furName(p.fur);
  if (!fur) return species;
  const out = t("pet_title", { species, species_lc: species.toLocaleLowerCase(), fur }).trim();
  return out.charAt(0).toLocaleUpperCase() + out.slice(1);
}

export function timeAgo(iso) {
  const sec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return t("time_now");
  const m = Math.floor(sec / 60);
  if (m < 60) return t("time_min", { n: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("time_hour", { n: h });
  const d = Math.floor(h / 24);
  if (d < 30) return t("time_day", { n: d });
  return new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "2-digit" });
}

// เวลาแบบนาฬิกา: "วันนี้ 14:32 น.", "เมื่อวาน 09:10 น.", "9 พ.ย. 18:05 น."
export function clockTime(iso) {
  const d = new Date(iso), now = new Date();
  const tm = d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", hour12: false }) + t("clock_suffix");
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 864e5);
  if (diff === 0) return t("today_at", { t: tm });
  if (diff === 1) return t("yesterday_at", { t: tm });
  return `${d.toLocaleDateString(locale(), { day: "numeric", month: "short" })} ${tm}`;
}
export function fullDateTime(iso) {
  return new Date(iso).toLocaleString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) + t("clock_suffix");
}
export const eventAt = (p) => p.happened_at || p.created_at;
export const seenAt = (s) => s.seen_at || s.created_at;
export const eventVerb = (p) => (p.status === "found" ? t("verb_found") : p.status === "lost" ? t("verb_lost") : "");

// ขยับหมุดเล็กน้อยรอบจุดกลางของพื้นที่ เพื่อไม่ให้ทับกัน และไม่เปิดเผยบ้านจริง
export function jitterAround(areaKey) {
  const a = AREAS[areaKey];
  const r = () => (Math.random() - 0.5) * 0.012;
  return { lat: a.lat + r(), lng: a.lng + r() };
}

// เก็บรหัสแก้ไขของประกาศที่ "เรา" ลงไว้ ในเบราว์เซอร์นี้
const TOKENS_KEY = "tamha-edit-tokens";
export function saveToken(id, token) {
  try {
    const all = JSON.parse(localStorage.getItem(TOKENS_KEY) || "{}");
    all[id] = token;
    localStorage.setItem(TOKENS_KEY, JSON.stringify(all));
  } catch {}
}
export function getToken(id) {
  try {
    return JSON.parse(localStorage.getItem(TOKENS_KEY) || "{}")[id] ?? null;
  } catch {
    return null;
  }
}

// ไฟล์ HEIC/HEIF จาก iPhone
export function isHeic(file) {
  return /hei[cf]/i.test(file.type) || /\.(heic|heif)$/i.test(file.name || "");
}

// ตรวจจากเนื้อไฟล์จริง: HEIC ที่ถูกตั้งชื่อเป็น .jpg จะมีคำว่า ftypheic/ftypmif1 อยู่ต้นไฟล์
export async function sniffHeic(file) {
  try {
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const tag = String.fromCharCode(...head.slice(4, 12));
    return /^ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1)/.test(tag);
  } catch {
    return false;
  }
}

// โหลดตัวแปลง HEIC (เก็บไว้ในเว็บเราเอง /vendor) เฉพาะตอนที่ต้องใช้
// ตัวแปลง HEIC: ใช้ heic-to (libheif รุ่นใหม่ รองรับรูป iPhone รุ่นใหม่) ถ้าโหลดไม่ได้ค่อยใช้ heic2any
let heicPromise;
const HEIC_LIBS = [
  { url: "/vendor/heic-to-1.5.2.js", pick: () => {
      const g = window.HeicTo; const fn = typeof g === "function" ? g : g?.heicTo;
      return fn ? (file) => fn({ blob: file, type: "image/jpeg", quality: 0.9 }) : null; } },
  { url: "/vendor/heic2any-0.0.4.js", pick: () =>
      window.heic2any ? (file) => window.heic2any({ blob: file, toType: "image/jpeg", quality: 0.9 }) : null },
];
function loadScript(url) {
  return new Promise((resolve, reject) => {
    const sc = document.createElement("script");
    sc.src = url; sc.async = true;
    sc.onload = resolve;
    sc.onerror = () => { sc.remove(); reject(new Error("load failed: " + url)); };
    document.head.appendChild(sc);
  });
}
function loadHeicConverter() {
  heicPromise ??= (async () => {
    for (const lib of HEIC_LIBS) {
      try {
        if (!lib.pick()) await loadScript(lib.url);
        const conv = lib.pick();
        if (conv) return conv;
      } catch (e) { console.warn("[tamha-nong]", e.message); }
    }
    heicPromise = null;
    throw new Error(t("heic_fail"));
  })();
  return heicPromise;
}

export function loadViaImg(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}

// ย่อรูปก่อนอัปโหลด (ประหยัดพื้นที่และโหลดเร็ว) รองรับ JPG, PNG, WebP, GIF, AVIF, HEIC
export async function resizeImage(file, max = 1400, quality = 0.85) {
  let src = file;
  if (isHeic(file) || (await sniffHeic(file))) {
    const convert = await loadHeicConverter();
    const out = await convert(file);
    src = Array.isArray(out) ? out[0] : out;
  }
  let img;
  try {
    img = await createImageBitmap(src, { imageOrientation: "from-image" });
  } catch {
    img = await loadViaImg(src);
  }
  const w = img.width, h = img.height;
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#ffffff"; // รูป PNG พื้นใสจะได้พื้นขาว
  ctx.fillRect(0, 0, c.width, c.height);
  // รูปพื้นหลังใส (PNG/WebP) พอเป็น JPEG จะกลายเป็นพื้นดำ จึงรองพื้นขาวก่อน
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  if (img.close) img.close();
  return await new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("resize failed"))), "image/jpeg", quality)
  );
}

// ลิงก์นำทางด้วย Google Maps (ฟรี ไม่ต้องใช้ API key) บนมือถือจะเปิดแอป Google Maps
export function gmapsUrl(lat, lng) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(5)},${lng.toFixed(5)}`;
}
export function gmapsAreaUrl(areaKey) {
  const a = AREAS[areaKey];
  return a ? gmapsUrl(a.lat, a.lng) : null;
}

// อนุญาตเฉพาะรูปจากที่เก็บรูปของเรา (กันลิงก์อันตราย เช่น javascript:)
// ต้องเป็นโปรเจกต์ Supabase ของเราเท่านั้น ไม่ใช่ของคนอื่น
const PHOTO_BASE = `${(process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "")}/storage/v1/object/public/pet-photos/`;
const PHOTO_PATH = /^\d{4}-\d{2}-\d{2}\/[A-Za-z0-9-]{8,60}\.(jpg|png|webp)$/;
export function safePhoto(url) {
  if (typeof url !== "string") return null;
  if (url.startsWith("/samples/") && /^\/samples\/[a-z0-9-]+\.jpg$/.test(url)) return url;
  return PHOTO_BASE.startsWith("https://") && url.startsWith(PHOTO_BASE) && PHOTO_PATH.test(url.slice(PHOTO_BASE.length)) ? url : null;
}

// ประกาศตัวอย่าง: คำอธิบายขึ้นต้นด้วย [ตัวอย่าง]
export const isSample = (p) => /^\s*\[ตัวอย่าง\]/.test(p?.description || "");
export const cleanDesc = (p) => (p?.description || "").replace(/^\s*\[ตัวอย่าง\]\s*/, "");

// สายพันธุ์ที่พบบ่อย (ไม่บังคับ) เก็บเป็นคีย์ภาษาอังกฤษตัวเล็ก ชื่อที่แสดงเป็นไทย/อังกฤษ
export const BREEDS = {
  dog: {
    mixed: ["พันธุ์ผสม / หมาไทย", "Mixed / Thai dog"], bangkaew: ["บางแก้ว", "Bangkaew"], thairidge: ["ไทยหลังอาน", "Thai Ridgeback"],
    golden: ["โกลเด้น รีทรีฟเวอร์", "Golden Retriever"], labrador: ["ลาบราดอร์", "Labrador"], shihtzu: ["ชิสุ", "Shih Tzu"],
    pomeranian: ["ปอมเมอเรเนียน", "Pomeranian"], chihuahua: ["ชิวาวา", "Chihuahua"], poodle: ["พุดเดิ้ล", "Poodle"],
    husky: ["ไซบีเรียน ฮัสกี้", "Siberian Husky"], beagle: ["บีเกิ้ล", "Beagle"], frenchie: ["เฟรนช์ บูลด็อก", "French Bulldog"],
    corgi: ["คอร์กี้", "Corgi"], pug: ["ปั๊ก", "Pug"], jackrussell: ["แจ็ค รัสเซลล์", "Jack Russell"], dachshund: ["ดัชชุน", "Dachshund"],
    shepherd: ["เยอรมัน เชพเพิร์ด", "German Shepherd"], pitbull: ["พิทบูล", "Pit Bull"],
  },
  cat: {
    mixed: ["แมวบ้าน / พันธุ์ผสม", "Domestic / Mixed"], siamese: ["วิเชียรมาศ", "Siamese"], khaomanee: ["ขาวมณี", "Khao Manee"],
    korat: ["โคราช (สีสวาด)", "Korat"], scottish: ["สก็อตติช โฟลด์", "Scottish Fold"], british: ["บริติช ช็อตแฮร์", "British Shorthair"],
    american: ["อเมริกัน ช็อตแฮร์", "American Shorthair"], persian: ["เปอร์เซีย", "Persian"], exotic: ["เอ็กโซติก", "Exotic Shorthair"],
    ragdoll: ["แร็กดอลล์", "Ragdoll"], mainecoon: ["เมนคูน", "Maine Coon"], bengal: ["เบงกอล", "Bengal"], munchkin: ["มันช์กิน", "Munchkin"],
    sphynx: ["สฟิงซ์", "Sphynx"],
  },
  rabbit: {
    mixed: ["พันธุ์ผสม / ไม่ทราบ", "Mixed / Unknown"], hollandlop: ["ฮอลแลนด์ลอป", "Holland Lop"], netherland: ["เนเธอร์แลนด์ดวอร์ฟ", "Netherland Dwarf"],
    lionhead: ["ไลอ้อนเฮด", "Lionhead"], minirex: ["มินิเร็กซ์", "Mini Rex"], minilop: ["มินิลอป", "Mini Lop"],
    angora: ["แองโกร่า", "Angora"], dutch: ["ดัตช์", "Dutch"], thai: ["กระต่ายไทย", "Thai rabbit"],
  },
  bird: {
    mixed: ["ไม่ทราบ", "Unknown"], budgie: ["หงส์หยก", "Budgerigar"], cockatiel: ["ค็อกคาเทล", "Cockatiel"],
    lovebird: ["เลิฟเบิร์ด", "Lovebird"], conure: ["ซันคอนัวร์ / คอนัวร์", "Conure"], greycheek: ["ฟอพัส / หงส์หยกแก้มเทา", "Parrotlet"],
    africangrey: ["แอฟริกันเกรย์", "African Grey"], macaw: ["มาคอว์", "Macaw"], cockatoo: ["กระตั้ว", "Cockatoo"],
    mynah: ["นกขุนทอง", "Hill Myna"], dove: ["นกเขา", "Dove"], pigeon: ["นกพิราบ", "Pigeon"], chicken: ["ไก่", "Chicken"],
  },
};

// กลุ่มชนิดสัตว์: หมา แมว หรือ "อื่นๆ" ที่พิมพ์ว่ากระต่าย/นก
export const RABBIT_RE = /กระต่าย|rabbit|bunny|兔|кролик/i;
export const BIRD_RE = /นก|bird|parrot|鸟|птиц|попуга|ไก่|chicken/i;
export function speciesGroup(p) {
  if (p.species !== "other") return p.species;
  const s = p.species_other || "";
  return RABBIT_RE.test(s) ? "rabbit" : BIRD_RE.test(s) ? "bird" : "other";
}
export function postBreed(p) {
  return breedName(speciesGroup(p), p.breed);
}
export function breedName(species, key) {
  const b = BREEDS[species]?.[key];
  if (!b) return "";
  return getLang() === "th" ? b[0] : b[1];
}

// รูปย่อของประกาศที่ลงหลังเปิดระบบรูปย่อ (ประกาศเก่าไม่มี ใช้รูปเต็ม)
const THUMB_SINCE = "2026-12-20T06:00:00Z";
export function thumbPhoto(post) {
  const src = safePhoto(post.photo_url);
  if (!src || !post.created_at || post.created_at < THUMB_SINCE) return src;
  return /\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(src) ? src.replace(/\.(jpg|png|webp)$/, "-t.jpg") : src;
}

// ลิงก์เพิ่มเพื่อนใน LINE จาก LINE ID (เปิดแอป LINE บนมือถือ)
export function lineUrl(id) {
  const v = String(id ?? "").trim().replace(/^@/, "");
  return /^[a-z0-9._-]{1,40}$/i.test(v) ? `https://line.me/ti/p/~${encodeURIComponent(v)}` : null;
}

// ค่าตอบแทน: ถ้าพิมพ์มาเป็นตัวเลขล้วน ใส่คอมมาและ "บาท" ให้ (เช่น 10000 -> 10,000 บาท)
export function rewardText(r) {
  const v = String(r ?? "").trim();
  if (/^\d[\d,]*$/.test(v)) return Number(v.replace(/,/g, "")).toLocaleString("en-US") + " " + (getLang() === "th" ? "บาท" : "THB");
  return v;
}
