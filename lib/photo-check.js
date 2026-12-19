// ตรวจรูปในเครื่องผู้ใช้ (ไม่ส่งรูปไปไหน) ว่าดูเหมือนสัตว์ไหม ใช้โมเดล MobileNet v1 0.25 (~2 MB)
// ใช้เพื่อ "เตือน" เท่านั้น ไม่บล็อกการลงประกาศ เพราะรูปน้องหายจริงมักมืด เบลอ หรือเห็นไม่เต็มตัว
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

// คืนค่าความน่าจะเป็นว่าเป็นสัตว์ (0-1) หรือ null ถ้าตรวจไม่ได้
// ImageNet คลาส 0-397 เป็นสัตว์ทั้งหมด (สุนัข 151-268, แมว 281-285, นก ปลา สัตว์เลื้อยคลาน ฯลฯ)
export async function animalScore(previewUrl) {
  try {
    const [model, img] = await Promise.all([getModel(), loadImage(previewUrl)]);
    const tf = window.tf;
    const probs = tf.tidy(() => model.predict(
      tf.image.resizeBilinear(tf.browser.fromPixels(img), [224, 224]).toFloat().div(127.5).sub(1).expandDims()
    ).dataSync());
    let p = 0;
    for (let i = 0; i < 398; i++) p += probs[i];
    return p;
  } catch (e) {
    console.warn("[tamha-nong] photo check skipped:", e?.message || e);
    return null;
  }
}
