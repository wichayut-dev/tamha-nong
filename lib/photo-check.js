// ตรวจรูปในเครื่องผู้ใช้ (ไม่ส่งรูปไปไหน) ว่าดูเหมือนสัตว์ไหม ใช้โมเดล MobileNet v1 0.25 (~2 MB)
// หน้าลงประกาศใช้ผลนี้เตือนเมื่อต่ำกว่า 0.30 และบล็อกเมื่อต่ำกว่า 0.15 (ตรวจไม่ได้ = ปล่อยผ่าน)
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

// คืนค่าความน่าจะเป็นว่าเป็นสัตว์ (0-1) หรือ null ถ้าตรวจไม่ได้
// ImageNet คลาส 0-397 เป็นสัตว์ทั้งหมด (สุนัข 151-268, แมว 281-285, นก ปลา สัตว์เลื้อยคลาน ฯลฯ)
export async function animalScore(previewUrl) {
  try {
    const [model, img] = await Promise.all([getModel(), loadImage(previewUrl)]);
    const tf = window.tf;
    const one = (src) => {
      const probs = tf.tidy(() => model.predict(
        tf.image.resizeBilinear(tf.browser.fromPixels(src), [224, 224]).toFloat().div(127.5).sub(1).expandDims()
      ).dataSync());
      let p = 0;
      for (let i = 0; i < 398; i++) p += probs[i];
      return p;
    };
    let best = one(img);
    for (const cv of cropsOf(img)) best = Math.max(best, one(cv));
    return best;
  } catch (e) {
    console.warn("[tamha-nong] photo check skipped:", e?.message || e);
    return null;
  }
}
