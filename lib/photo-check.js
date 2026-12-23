// ตรวจรูปในเครื่องผู้ใช้ (ไม่ส่งรูปไปไหน) ว่าดูเหมือนสัตว์ไหม ใช้โมเดล MobileNet v1 0.25 (~2 MB)
// ตรวจไม่ได้ = ให้ผู้ใช้ติ๊กยืนยันเองในหน้าลงประกาศ
const TFJS = "/vendor/tf-4.22.0.min.js";
const MODEL = "https://storage.googleapis.com/tfjs-models/tfjs/mobilenet_v1_0.25_224/model.json";

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.crossOrigin = "anonymous";
    s.onload = resolve;
    s.onerror = () => reject(new Error("load " + src));
    document.head.appendChild(s);
  });
}

let modelPromise = null;
function getModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      // tfjs จะลองใช้ eval ถ้าไม่มีตัวแปรนี้ ซึ่ง CSP ของเว็บไม่อนุญาต ประกาศไว้ก่อนจึงไม่ต้องเปิด unsafe-eval
      if (!("regeneratorRuntime" in window)) window.regeneratorRuntime = undefined;
      await loadScript(TFJS);
      return window.tf.loadLayersModel(MODEL);
    })().catch((e) => { modelPromise = null; throw e; });
  }
  return modelPromise;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

// ตัดภาพเป็นชิ้นเพื่อตรวจซ้ำ: ทั้งภาพ + กลาง 60% + มุมละ 60% รวม 15 ครั้ง (~150 ms)
// จำเป็นเพราะรูปน้องที่ยืนไกล ๆ หรือมุมกล้องวงจรปิด ตรวจทั้งภาพได้คะแนนต่ำมาก (0.03) แต่ตัดเฉพาะกลางได้ 0.80
function cropsOf(img) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const out = [];
  const cut = (sx, sy, cw, ch) => {
    const cv = document.createElement("canvas");
    cv.width = Math.round(cw); cv.height = Math.round(ch);
    cv.getContext("2d").drawImage(img, Math.round(sx), Math.round(sy), Math.round(cw), Math.round(ch), 0, 0, cv.width, cv.height);
    out.push({ cv, rect: [sx / w, sy / h, cw / w, ch / h] });
  };
  // กลาง 60% + มุมละ 60%
  const cw = w * 0.6, ch = h * 0.6;
  for (const [sx, sy] of [[(w - cw) / 2, (h - ch) / 2], [0, 0], [w - cw, 0], [0, h - ch], [w - cw, h - ch]]) cut(sx, sy, cw, ch);
  // ตาราง 3x3 ขนาด 40% (ซ้อนกัน) สำหรับน้องตัวเล็กในภาพ เช่นนอนอยู่บนเตียงไกล ๆ
  const zw = w * 0.4, zh = h * 0.4;
  for (const fy of [0, 0.3, 0.6]) for (const fx of [0, 0.3, 0.6]) cut(w * fx, h * fy, zw, zh);
  return out;
}

// ความละเอียดของภาพ ใช้คัดรูปสีพื้นหรือรูปเปล่าที่ไม่มีอะไรอยู่ข้างใน
// วัดสองค่า: ค่าขอบดิบ (raw) และค่าขอบหลังยืดคอนทราสต์ (norm)
// ต้องยืดคอนทราสต์ก่อน ไม่งั้นรูปน้องตอนกลางคืนที่มืดมาก ๆ จะถูกมองว่าเป็นรูปเปล่า
function detailOf(img) {
  const c = document.createElement("canvas");
  c.width = 96; c.height = 96;
  const x = c.getContext("2d");
  x.drawImage(img, 0, 0, 96, 96);
  const d = x.getImageData(0, 0, 96, 96).data;
  const g = new Float32Array(96 * 96);
  let mn = 255, mx = 0;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    g[j] = v;
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  const edge = (src) => {
    let sum = 0, n = 0;
    for (let y = 1; y < 95; y++) {
      for (let xx = 1; xx < 95; xx++) {
        const i = y * 96 + xx;
        sum += Math.abs(4 * src[i] - src[i - 1] - src[i + 1] - src[i - 96] - src[i + 96]);
        n++;
      }
    }
    return sum / n;
  };
  const raw = edge(g);
  if (mx - mn < 8) return { raw, norm: 0 };
  const k = 255 / (mx - mn);
  const g2 = new Float32Array(g.length);
  for (let i = 0; i < g.length; i++) g2[i] = (g[i] - mn) * k;
  return { raw, norm: edge(g2) };
}

// ช่วงคลาส ImageNet ของสัตว์แต่ละชนิด (สุนัขรวมหมาป่า/จิ้งจอก เพราะหมาไทยหลายตัวตกไปอยู่กลุ่มนั้น)
const SPECIES_RANGE = { dog: [151, 275], cat: [281, 293] };
const ANIMAL_END = 397;        // คลาส 0-397 เป็นสัตว์ทั้งหมด
const MIN_DETAIL = 3;          // ค่าขอบหลังยืดคอนทราสต์ ต่ำกว่านี้คือรูปเปล่า (สีพื้น = 0, น้องไกล ๆ = 5.7, มืดเบลอ = 7.9)
const MIN_RAW_DETAIL = 1;      // รูปสีพื้นหรือไล่เฉดล้วน ๆ ค่าขอบดิบแทบเป็นศูนย์
const BLOCK_ANIMAL = 0.25;     // ความน่าจะเป็นว่าเป็นสัตว์ ต่ำกว่านี้ = ไม่ให้ลง
const WARN_ANIMAL = 0.6;       // ต่ำกว่านี้ = ลงได้แต่ขึ้นเตือนให้เช็กรูป
const OK_SPECIES = 0.35;       // ผ่านทันทีได้ต้องมั่นใจว่าเป็นชนิดที่เลือก (หมา/แมว) อย่างน้อยเท่านี้
// หมา หมาป่า จิ้งจอก แมว รวมกัน: เลือกหมา/แมวแล้วคะแนนกลุ่มนี้ต่ำกว่านี้ทุกมุม = ไม่มีน้องในรูป ไม่ให้ลง
// วัดจริง: รูปหัวใจ 3 มิติได้ 0.02 (โมเดลเห็นเป็น "หนอน" จึงผ่านด่านสัตว์รวม) หมาแมวจริง 45 แบบ ทั้งมืด เบลอ ตัวเล็ก ต่ำสุด 0.38
const PET_RANGE = [151, 293];
export const BLOCK_PET = 0.1;
// คลาสที่บอกว่าเป็นภาพวาด/สิ่งพิมพ์/หน้าจอ: comic book, book jacket, web site, menu, envelope
const ART = new Set([917, 921, 916, 922, 549]);

// หาว่าตัวสัตว์อยู่ตรงไหนของภาพ จากคะแนนของแต่ละชิ้นที่ตัดไปตรวจ (แผนที่ความร้อนหยาบ ๆ 12x12)
// คืนกรอบ 4:3 เป็นสัดส่วนของภาพ {x,y,w,h} หรือ null ถ้าไม่ชัดหรือครอปแล้วแทบไม่ต่างจากทั้งภาพ
export function focusFromViews(views, W, H) {
  const N = 12;
  const heat = new Float32Array(N * N), cnt = new Float32Array(N * N);
  for (const { rect: [rx, ry, rw, rh], score } of views) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const cx = (i + 0.5) / N, cy = (j + 0.5) / N;
      if (cx >= rx && cx <= rx + rw && cy >= ry && cy <= ry + rh) { heat[j * N + i] += score; cnt[j * N + i] += 1; }
    }
  }
  let max = 0;
  const avg = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) { avg[k] = cnt[k] ? heat[k] / cnt[k] : 0; if (avg[k] > max) max = avg[k]; }
  if (max < 0.3) return null;
  const thr = Math.max(0.5 * max, 0.2);
  let x0 = N, y0 = N, x1 = -1, y1 = -1;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (avg[j * N + i] >= thr) { x0 = Math.min(x0, i); y0 = Math.min(y0, j); x1 = Math.max(x1, i); y1 = Math.max(y1, j); }
  if (x1 < 0) return null;
  // กรอบเป็นพิกเซล เผื่อขอบ 12% แล้วบังคับสัดส่วน 4:3 ไม่ให้เล็กกว่า 45% ของภาพ
  let bx0 = (x0 / N) * W, bx1 = ((x1 + 1) / N) * W, by0 = (y0 / N) * H, by1 = ((y1 + 1) / N) * H;
  const mx = (bx1 - bx0) * 0.12, my = (by1 - by0) * 0.12;
  bx0 -= mx; bx1 += mx; by0 -= my; by1 += my;
  let bw = Math.max(bx1 - bx0, W * 0.45), bh = Math.max(by1 - by0, H * 0.45);
  const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2;
  if (bw / bh < 4 / 3) bw = bh * (4 / 3); else bh = bw * (3 / 4);
  if (bw > W) { bw = W; bh = bw * 0.75; }
  if (bh > H) { bh = H; bw = bh * (4 / 3); }
  let x = Math.min(Math.max(cx - bw / 2, 0), W - bw), y = Math.min(Math.max(cy - bh / 2, 0), H - bh);
  if ((bw * bh) / (W * H) > 0.8) return null;
  return { x: x / W, y: y / H, w: bw / W, h: bh / H };
}

// ตัดภาพตามกรอบเป็น JPEG กว้าง outW (ใช้ทำรูปย่อหน้าแรกให้เห็นน้องชัด รูปเต็มยังเก็บไว้ตามเดิม)
export async function cropToBlob(previewUrl, focus, outW = 560, quality = 0.8) {
  const img = await loadImage(previewUrl);
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  const sw = focus.w * W, sh = focus.h * H;
  const cv = document.createElement("canvas");
  cv.width = outW; cv.height = Math.round(outW * sh / sw);
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, focus.x * W, focus.y * H, sw, sh, 0, 0, cv.width, cv.height);
  return await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("crop failed"))), "image/jpeg", quality));
}

// ตัดสินผลจากคะแนน แยกออกมาให้ทดสอบได้
export function decide({ known, flat, top1Animal, animal, pet, art, strong, veryStrong, spec }) {
  if (flat || !top1Animal || animal < BLOCK_ANIMAL || (known && pet < BLOCK_PET)) return "block";
  return !known || art || !(strong >= 2 || veryStrong) || spec < OK_SPECIES || animal < WARN_ANIMAL ? "warn" : "ok";
}

// ตรวจรูปในเครื่อง คืน { verdict: "ok" | "warn" | "block", animal, species, detail }
// หรือ null ถ้าตรวจไม่ได้ (โมเดลโหลดไม่ขึ้น) ให้ผู้ใช้ยืนยันเองแทน
export async function checkPhoto(previewUrl, species) {
  try {
    const [model, img] = await Promise.all([getModel(), loadImage(previewUrl)]);
    const tf = window.tf;
    const [lo, hi] = SPECIES_RANGE[species] || [0, ANIMAL_END];
    let animal = 0, spec = 0, pet = 0, top1Animal = false, art = false, strong = 0, veryStrong = false;
    const views = [];
    const known0 = species === "dog" || species === "cat";
    const heatViews = [];
    for (const view of [{ cv: img, rect: null }, ...cropsOf(img)]) {
      const src = view.cv;
      const probs = tf.tidy(() => model.predict(
        tf.image.resizeBilinear(tf.browser.fromPixels(src), [224, 224]).toFloat().div(127.5).sub(1).expandDims()
      ).dataSync());
      let a = 0, sp = 0, pt = 0, best = 0;
      for (let i = 0; i < probs.length; i++) {
        if (i <= ANIMAL_END) a += probs[i];
        if (i >= lo && i <= hi) sp += probs[i];
        if (i >= PET_RANGE[0] && i <= PET_RANGE[1]) pt += probs[i];
        if (probs[i] > probs[best]) best = i;
      }
      pet = Math.max(pet, pt);
      animal = Math.max(animal, a);
      spec = Math.max(spec, sp);
      if (best <= ANIMAL_END) top1Animal = true;
      // มุมมองที่ "เห็นชัด": อันดับหนึ่งเป็นชนิดที่เลือก และมั่นใจพอสมควร
      views.push([best, +probs[best].toFixed(2), +sp.toFixed(2)]);
      if (view.rect) heatViews.push({ rect: view.rect, score: known0 ? sp : a });
      // นับจากคะแนนรวมทั้งกลุ่ม (หมาทุกสายพันธุ์) ไม่ใช่สายพันธุ์เดียว: หมาขาวบนเตียงได้รวม 0.80/0.53/0.85 แต่สายพันธุ์สูงสุดแค่ 0.14-0.22
      // ภาพวาด Ettin มีอันดับหนึ่งเป็นหมาแค่มุมเดียว จึงยังไม่ผ่าน (ต้องอย่างน้อย 2 มุม)
      if (best >= lo && best <= hi && sp >= 0.5) strong++;
      if (best >= lo && best <= hi && probs[best] >= 0.5 && sp >= 0.9) veryStrong = true;
      if (ART.has(best)) art = true;
    }
    const detail = detailOf(img);
    // top1Animal คือด่านสำคัญ: รูปการ์ตูน รูปของ รูปหน้าจอ ได้คะแนนสัตว์รวมสูงได้
    // แต่คลาสอันดับหนึ่งจะไม่ใช่สัตว์ ส่วนรูปน้องจริงอันดับหนึ่งเป็นสัตว์เสมอแม้มืดหรือไกล
    const flat = detail.norm < MIN_DETAIL || detail.raw < MIN_RAW_DETAIL;
    // ผ่านทันที ("ok") เฉพาะรูปที่มั่นใจว่าเป็นหมาหรือแมวตรงกับที่เลือก
    // ต้องเห็นชัดอย่างน้อย 2 มุมจาก 15 หรือมุมเดียวที่ชัดมาก
    // (ภาพวาดปีศาจ Ettin: มุมเดียวที่อันดับหนึ่งเป็นหมาแต่มั่นใจแค่ 0.18 / บีเกิ้ลจริง: 6 มุม มั่นใจ 0.7-0.9)
    // อย่างอื่นทั้งหมด (สัตว์ชนิดอื่น ภาพวาดสัตว์ประหลาด ชนิด "อื่นๆ") ได้ "warn" = ลงได้แต่ซ่อนรอผู้ดูแลอนุมัติ
    const known = species === "dog" || species === "cat";
    const scores = { known, flat, top1Animal, animal, pet, art, strong, veryStrong, spec };
    const verdict = decide(scores);
    // บล็อกเพราะไม่เห็นหมาแมวอย่างเดียว: รูป "ฉันเห็นตัวนี้" มักถ่ายไกล จึงให้หน้านั้นผ่อนเป็นรอตรวจแทน
    const soft = verdict === "block" && decide({ ...scores, pet: 1 }) !== "block";
    const focus = focusFromViews(heatViews, img.naturalWidth || img.width, img.naturalHeight || img.height);
    return { verdict, soft, animal, pet, species: spec, detail: +detail.norm.toFixed(2), strong, views, focus };
  } catch (e) {
    console.warn("[tamha-nong] photo check skipped:", e?.message || e);
    return null;
  }
}

// "ลายนิ้วมือหน้าตา" ของน้องในรูป: ความน่าจะเป็นของสายพันธุ์/ชนิดสัตว์ (คลาส 0..ANIMAL_END)
// เอาค่าสูงสุดจากทั้งภาพ + ชิ้นที่ตัด (เผื่อน้องตัวเล็กในภาพ) ใช้เทียบว่ารูปร่างหน้าตาใกล้กันไหม
const lookCache = new Map();
export function lookVector(url) {
  if (!url) return Promise.resolve(null);
  if (!lookCache.has(url)) {
    lookCache.set(url, (async () => {
      const [model, img] = await Promise.all([getModel(), loadImage(url)]);
      const tf = window.tf;
      const v = new Float32Array(ANIMAL_END + 1);
      const parts = [img, ...cropsOf(img).slice(0, 5).map((c) => c.cv)];
      for (const src of parts) {
        const probs = tf.tidy(() => model.predict(
          tf.image.resizeBilinear(tf.browser.fromPixels(src), [224, 224]).toFloat().div(127.5).sub(1).expandDims()
        ).dataSync());
        for (let i = 0; i <= ANIMAL_END; i++) if (probs[i] > v[i]) v[i] = probs[i];
      }
      return v;
    })().catch(() => null));
  }
  return lookCache.get(url);
}

// ความเหมือน 0..1 (cosine) ระหว่างสองรูป
export function lookSimilarity(a, b) {
  if (!a || !b) return null;
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? d / Math.sqrt(na * nb) : null;
}
