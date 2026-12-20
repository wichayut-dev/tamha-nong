// ตรวจรูปในเครื่องผู้ใช้ (ไม่ส่งรูปไปไหน) ว่าดูเหมือนสัตว์ไหม ใช้โมเดล MobileNet v1 0.25 (~2 MB)
// ตรวจไม่ได้ = ให้ผู้ใช้ติ๊กยืนยันเองในหน้าลงประกาศ
const TFJS = "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js";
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
    out.push(cv);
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
// คลาสที่บอกว่าเป็นภาพวาด/สิ่งพิมพ์/หน้าจอ: comic book, book jacket, web site, menu, envelope
const ART = new Set([917, 921, 916, 922, 549]);

// ตรวจรูปในเครื่อง คืน { verdict: "ok" | "warn" | "block", animal, species, detail }
// หรือ null ถ้าตรวจไม่ได้ (โมเดลโหลดไม่ขึ้น) ให้ผู้ใช้ยืนยันเองแทน
export async function checkPhoto(previewUrl, species) {
  try {
    const [model, img] = await Promise.all([getModel(), loadImage(previewUrl)]);
    const tf = window.tf;
    const [lo, hi] = SPECIES_RANGE[species] || [0, ANIMAL_END];
    let animal = 0, spec = 0, top1Animal = false, art = false, strong = 0, veryStrong = false;
    const views = [];
    for (const src of [img, ...cropsOf(img)]) {
      const probs = tf.tidy(() => model.predict(
        tf.image.resizeBilinear(tf.browser.fromPixels(src), [224, 224]).toFloat().div(127.5).sub(1).expandDims()
      ).dataSync());
      let a = 0, sp = 0, best = 0;
      for (let i = 0; i < probs.length; i++) {
        if (i <= ANIMAL_END) a += probs[i];
        if (i >= lo && i <= hi) sp += probs[i];
        if (probs[i] > probs[best]) best = i;
      }
      animal = Math.max(animal, a);
      spec = Math.max(spec, sp);
      if (best <= ANIMAL_END) top1Animal = true;
      // มุมมองที่ "เห็นชัด": อันดับหนึ่งเป็นชนิดที่เลือก และมั่นใจพอสมควร
      views.push([best, +probs[best].toFixed(2), +sp.toFixed(2)]);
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
    const verdict = (flat || !top1Animal || animal < BLOCK_ANIMAL) ? "block"
      : (!known || art || !(strong >= 2 || veryStrong) || spec < OK_SPECIES || animal < WARN_ANIMAL) ? "warn" : "ok";
    return { verdict, animal, species: spec, detail: +detail.norm.toFixed(2), strong, views };
  } catch (e) {
    console.warn("[tamha-nong] photo check skipped:", e?.message || e);
    return null;
  }
}
