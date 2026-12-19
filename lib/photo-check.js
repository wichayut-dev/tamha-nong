// ตรวจรูปในเครื่องผู้ใช้ (ไม่ส่งรูปไปไหน) ว่าดูเหมือนสัตว์ไหม ใช้โมเดล MobileNet ขนาดเล็ก (~2 MB)
// ใช้เพื่อ "เตือน" เท่านั้น ไม่บล็อกการลงประกาศ เพราะรูปน้องหายจริงมักมืด เบลอ หรือเห็นไม่เต็มตัว
const TFJS = "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js";
const MOBILENET = "https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js";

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
      await loadScript(TFJS);
      await loadScript(MOBILENET);
      return window.mobilenet.load({ version: 1, alpha: 0.25 });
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
    const probs = tf.tidy(() => tf.softmax(model.infer(img, false)).dataSync());
    let p = 0;
    for (let i = 0; i < 398; i++) p += probs[i];
    return p;
  } catch (e) {
    console.warn("[tamha-nong] photo check skipped:", e?.message || e);
    return null;
  }
}
