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

// ตัดภาพเป็นชิ้นเพื่อตรวจซ้ำ: ทั้งภาพ + กลาง 60% + มุมละ 60% รวม 6 ครั้ง (~70 ms)
// จำเป็นเพราะรูปน้องที่ยืนไกล ๆ หรือมุมกล้องวงจรปิด ตรวจทั้งภาพได้คะแนนต่ำมาก (0.03) แต่ตัดเฉพาะกลางได้ 0.80
function cropsOf(img) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const cw = Math.round(w * 0.6), ch = Math.round(h * 0.6);
  const boxes = [[(w - cw) / 2, (h - ch) / 2], [0, 0], [w - cw, 0], [0, h - ch], [w - cw, h - ch]];
  return boxes.map(([sx, sy]) => {
    const cv = document.createElement("canvas");
    cv.width = cw; cv.height = ch;
    cv.getContext("2d").drawImage(img, Math.round(sx), Math.round(sy), cw, ch, 0, 0, cw, ch);
    return cv;
  });
}

// ความละเอียดของภาพ (ค่าขอบเฉลี่ย) ใช้คัดรูปสีพื้นหรือไล่เฉดที่ไม่มีอะไรอยู่ข้างใน
// สีพื้นเรียบ = 0, ไล่เฉด = 1.3, น้องยืนไกล ๆ = 4.8, แมวชัด = 15, ไซบีเรียน = 22
function detailOf(img) {
  const c = document.createElement("canvas");
  c.width = 96; c.height = 96;
  const x = c.getContext("2d");
  x.drawImage(img, 0, 0, 96, 96);
  const d = x.getImageData(0, 0, 96, 96).data;
  const g = new Float32Array(96 * 96);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  let sum = 0, n = 0;
  for (let y = 1; y < 95; y++) {
    for (let xx = 1; xx < 95; xx++) {
      const i = y * 96 + xx;
      sum += Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - 96] - g[i + 96]);
      n++;
    }
  }
  return sum / n;
}

// ช่วงคลาส ImageNet ของสัตว์แต่ละชนิด (สุนัขรวมหมาป่า/จิ้งจอก เพราะหมาไทยหลายตัวตกไปอยู่กลุ่มนั้น)
const SPECIES_RANGE = { dog: [151, 275], cat: [281, 293] };
const ANIMAL_END = 397;        // คลาส 0-397 เป็นสัตว์ทั้งหมด
const MIN_DETAIL = 2.5;        // ต่ำกว่านี้คือรูปเปล่า ไม่มีอะไรให้ดู
const BLOCK_ANIMAL = 0.25;     // ความน่าจะเป็นว่าเป็นสัตว์ ต่ำกว่านี้ = ไม่ให้ลง
const WARN_ANIMAL = 0.6;       // ต่ำกว่านี้ = ลงได้แต่ขึ้นเตือนให้เช็กรูป
const WARN_SPECIES = 0.15;     // ดูไม่เหมือนชนิดที่เลือกไว้ = เตือน

// ตรวจรูปในเครื่อง คืน { verdict: "ok" | "warn" | "block", animal, species, detail }
// หรือ null ถ้าตรวจไม่ได้ (โมเดลโหลดไม่ขึ้น) ให้ผู้ใช้ยืนยันเองแทน
export async function checkPhoto(previewUrl, species) {
  try {
    const [model, img] = await Promise.all([getModel(), loadImage(previewUrl)]);
    const tf = window.tf;
    const [lo, hi] = SPECIES_RANGE[species] || [0, ANIMAL_END];
    let animal = 0, spec = 0, top1Animal = false;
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
    }
    const detail = detailOf(img);
    // top1Animal คือด่านสำคัญ: รูปการ์ตูน รูปของ รูปหน้าจอ ได้คะแนนสัตว์รวมสูงได้
    // แต่คลาสอันดับหนึ่งจะไม่ใช่สัตว์ ส่วนรูปน้องจริงอันดับหนึ่งเป็นสัตว์เสมอแม้มืดหรือไกล
    const verdict = (detail < MIN_DETAIL || !top1Animal || animal < BLOCK_ANIMAL) ? "block"
      : (animal < WARN_ANIMAL || spec < WARN_SPECIES) ? "warn" : "ok";
    return { verdict, animal, species: spec, detail };
  } catch (e) {
    console.warn("[tamha-nong] photo check skipped:", e?.message || e);
    return null;
  }
}
