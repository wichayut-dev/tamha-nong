"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import ImagePicker from "@/components/ImagePicker";
import WhenPicker, { toLocalInput } from "@/components/WhenPicker";
import SetupNotice from "@/components/SetupNotice";
import { createPost, isConfigured, uploadPhoto , uploadPhotoWithThumb } from "@/lib/supabase";
import { AREAS, FUR, areaName, furName, jitterAround, nearestArea, saveToken , BREEDS, breedName, speciesGroup , resizeImage } from "@/lib/data";
import { t } from "@/lib/i18n";
import { checkPhoto, cropToBlob } from "@/lib/photo-check";

const LocationPicker = dynamic(() => import("@/components/LocationPicker"), { ssr: false, loading: () => <div className="picker-map skeleton" style={{ height: 300, aspectRatio: "auto" }} /> });

const CHECK_TIMEOUT = 12000; // ตรวจนานกว่านี้ถือว่าตรวจไม่ได้
const PHONE_RE = /^[0-9+\- ]{9,15}$/;

export default function NewPostPage() {
  const router = useRouter();
  const [photoWarn, setPhotoWarn] = useState(false);
  const [f, setF] = useState({
    status: "lost", species: "dog", species_other: "", name: "", fur: "", area: "", breed: "",
    description: "", reward: "", contact_name: "", phone: "", line_id: "", happened_at: "",
  });
  const [photo, setPhoto] = useState(null);
  // สถานะการตรวจรูป: checking = กำลังตรวจ, ok/warn/blocked = ผลตรวจ, unknown = ตรวจไม่ได้
  const [photoCheck, setPhotoCheck] = useState("");
  const [photoDebug, setPhotoDebug] = useState(null);
  const [crop, setCrop] = useState(null);   // { blob, url } รูปย่อที่ครอปรอบตัวน้อง
  const [useCrop, setUseCrop] = useState(true);
  const [photoOk, setPhotoOk] = useState(false); // ผู้ใช้ยืนยันเองเมื่อระบบตรวจไม่ได้
  const [photoReview, setPhotoReview] = useState("");  // ผลตรวจที่จะส่งให้ฐานข้อมูล
  const [pending, setPending] = useState(false);       // ลงแล้วแต่รอผู้ดูแลตรวจรูป
  const resultRef = useRef(null);
  useEffect(() => {
    setPhotoWarn(false);
    setPhotoOk(false);
    resultRef.current = null;
    setCrop(null); setUseCrop(true);
    if (!photo?.preview) return setPhotoCheck("");
    let alive = true;
    setPhotoCheck("checking");
    // โมเดลโหลดไม่ขึ้นหรือช้าผิดปกติ ถือว่าตรวจไม่ได้ แล้วให้ผู้ใช้ยืนยันเองแทน
    const job = Promise.race([
      checkPhoto(photo.preview, f.species),
      new Promise((res) => setTimeout(() => res(null), CHECK_TIMEOUT)),
    ]);
    resultRef.current = job;
    job.then((r) => {
      if (!alive) return;
      setPhotoReview(r === null ? "unknown" : r.verdict);
      setPhotoCheck(r === null ? "unknown" : r.verdict === "block" ? "blocked" : r.verdict);
      if (r && r.verdict !== "ok") setPhotoWarn(true);
      if (r && r.verdict !== "block" && r.focus) {
        cropToBlob(photo.preview, r.focus).then((blob) => { if (alive) setCrop({ blob, url: URL.createObjectURL(blob) }); }).catch(() => {});
      }
      // เปิด /new?debug=1 เพื่อดูคะแนนตรวจรูปแต่ละมุม (ใช้ปรับเกณฑ์)
      if (r && /[?&]debug=1/.test(window.location.search)) setPhotoDebug(r);
      // เปิด /new?debug=1 เพื่อดูคะแนนตรวจรูปแต่ละมุม (ใช้ปรับเกณฑ์)
    });
    return () => { alive = false; };
  }, [photo, f.species]);
  const [placePhoto, setPlacePhoto] = useState(null); // รูปสถานที่
  const [loc, setLoc] = useState(null); // หมุดที่ผู้ใช้ปัก
  const [err, setErr] = useState("");
  const [bad, setBad] = useState(""); // id ของช่องบังคับที่ยังไม่ได้กรอก
  const [step, setStep] = useState(""); // ข้อความสถานะระหว่างบันทึก

  // กดเมนู "แจ้งสัตว์เลี้ยงหาย/แจ้งพบสัตว์เลี้ยง" ขณะอยู่หน้านี้ ให้สลับประเภทตาม
  useEffect(() => {
    const on = (e) => { if (e.detail === "lost" || e.detail === "found") { setF((s) => ({ ...s, status: e.detail })); window.scrollTo({ top: 0, behavior: "smooth" }); } };
    window.addEventListener("tamha:post-type", on);
    return () => window.removeEventListener("tamha:post-type", on);
  }, []);

  // เลือกประเภทจากปุ่มหน้าแรก และเติมข้อมูลติดต่อที่เคยกรอกไว้
  useEffect(() => {
    const type = new URLSearchParams(window.location.search).get("type");
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem("tamha-contact") || "{}"); } catch {}
    setF((s) => ({
      ...s,
      ...(type === "lost" || type === "found" ? { status: type } : {}),
      contact_name: saved.contact_name || "", phone: saved.phone || "", line_id: saved.line_id || "",
      happened_at: toLocalInput(new Date()),
    }));
  }, []);

  if (!isConfigured) return <SetupNotice />;

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const pick = (k, v) => setF((s) => ({ ...s, [k]: v }));

  async function onSubmit(e) {
    e.preventDefault();
    setErr("");
    // ช่องบังคับ: เลื่อนไปที่ช่องที่ยังไม่ได้กรอก พร้อมกรอบแดง
    const need = (id, key) => {
      setBad(id);
      const el = document.getElementById(id);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      if (el && "focus" in el) setTimeout(() => el.focus({ preventScroll: true }), 350);
      setErr(t(key));
    };
    setBad("");
    if (f.status === "lost" && !photo) return need("photo", "err_photo_req");
    if (!f.fur) return need("fur", "err_fur_req");
    if (!f.area && !loc) return need("area", "err_area_req");
    if (!f.description.trim()) return need("description", "err_desc");
    const when = new Date(f.happened_at);
    if (isNaN(when) || when.getTime() > Date.now() + 5 * 60000) return setErr(t(f.status === "lost" ? "err_future_lost" : "err_future_found"));
    if (f.line_id.trim() && !/^[A-Za-z0-9._@-]{1,40}$/.test(f.line_id.trim())) return setErr(t("err_line"));
    if (!PHONE_RE.test(f.phone.trim())) return need("phone", "err_phone");
    try {
      if (photo) {
        setStep(t("step_check_photo"));
        // ถ้ายังไม่มีผลตรวจค้างอยู่ ให้ตรวจเดี๋ยวนั้นเลย จะได้ไม่มีทางหลุด
        const r = await (resultRef.current || Promise.race([
          checkPhoto(photo.preview, f.species),
          new Promise((res) => setTimeout(() => res(null), CHECK_TIMEOUT)),
        ]));
        setStep("");
        const stop = (key, state) => {
          setPhotoCheck(state);
          document.getElementById("photo")?.scrollIntoView({ block: "center", behavior: "smooth" });
          setErr(t(key));
        };
        setPhotoReview(r === null ? "unknown" : r.verdict);
        if (r && r.verdict === "block") { setPhotoWarn(true); return stop("photo_blocked", "blocked"); }
        // ตรวจไม่ได้ (โมเดลโหลดไม่ขึ้น/ช้าเกินไป) ต้องให้เจ้าของประกาศยืนยันเองก่อน
        if (r === null && !photoOk) return stop("photo_confirm_err", "unknown");
        // รูปน่าสงสัย ลงได้แต่ต้องติ๊กยืนยันก่อน ไม่ใช่เตือนแล้วผ่านเลย
        if (r && r.verdict === "warn" && !photoOk) { setPhotoWarn(true); return stop("photo_confirm_warn_err", "warn"); }
      }
      let photo_url = null;
      if (photo) { setStep(t("step_upload")); let thumb = null;
        try { thumb = crop && useCrop ? crop.blob : await resizeImage(photo.blob, 480, 0.75); } catch {}
        photo_url = await uploadPhotoWithThumb(photo.blob, thumb); }
      let place_photo_url = null;
      if (placePhoto) { setStep(t("step_upload_place")); place_photo_url = await uploadPhoto(placePhoto.blob); }
      setStep(t("step_save"));
      const { id, edit_token, pending } = await createPost({
        ...f, breed: BREEDS[speciesGroup(f)]?.[f.breed] ? f.breed : null, happened_at: when.toISOString(), ...(loc ?? jitterAround(f.area)),
        photo_url, place_photo_url,
        photo_check: photo_url ? (photoReview || "unknown") : "none",
      });
      saveToken(id, edit_token);
      try { localStorage.setItem("tamha-contact", JSON.stringify({ contact_name: f.contact_name, phone: f.phone, line_id: f.line_id })); } catch {}
      // ประกาศที่รอผู้ดูแลตรวจรูปยังเปิดดูไม่ได้ (ถูกซ่อน) จึงบอกผลตรงนี้แทนการพาไปหน้าประกาศ
      if (pending) { setStep(""); return setPending(true); }
      router.push(`/p/${id}?new=1`);
    } catch (e2) {
      setErr(t("post_fail", { e: e2.message }));
      setStep("");
    }
  }

  const seg = (k, options) => (
    <div className="seg" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map(([v, label]) => (
        <button type="button" key={v} aria-pressed={f[k] === v} onClick={() => pick(k, v)}>{label}</button>
      ))}
    </div>
  );

  if (pending) return (
    <section className="form-page pending-page">
      <h2 className="page-title">{t("pending_title")}</h2>
      <p>{t(photoReview === "ok" || !photo ? "pending_body_other" : "pending_body")}</p>
      <p className="meta">{t("pending_note")}</p>
      <a className="btn" href="/">{t("back_home")}</a>
    </section>
  );

  return (
    <form className="form-page" onSubmit={onSubmit} noValidate>
      <div>
        <h2 className="page-title">{t("new_title")}</h2>
        <p className="meta" style={{ margin: "4px 0 0" }}>{t("new_sub")}</p>
      </div>

      <section className="panel">
        {seg("status", [["lost", t("cta_lost")], ["found", t("cta_found")]])}
        {seg("species", [["dog", t("species.dog")], ["cat", t("species.cat")], ["other", t("species.other")]])}
        {f.species === "other" && (
          <label className="f">{t("what_animal")} <span className="hint">{t("what_animal_hint")}</span>
            <input id="species_other" type="text" maxLength={30} value={f.species_other} onChange={set("species_other")} />
            <span className="quick-sp">
              {[["rabbit", t("sp_rabbit")], ["bird", t("sp_bird")]].map(([k, label]) => (
                <button key={k} type="button" className={`chip sp-${k}`} aria-pressed={speciesGroup(f) === k}
                  onClick={() => setF((v) => ({ ...v, species_other: label, breed: "" }))}>{label}</button>
              ))}
            </span>
          </label>
        )}
      </section>

      <section className="panel">
        <h3>{t("photos")} {f.status === "lost" ? <span className="req">*</span> : <span className="hint">{t("optional")}</span>}</h3>
        <div className={bad === "photo" && !photo ? "bad-box" : undefined}>
          <ImagePicker id="photo" value={photo} onChange={setPhoto} label={t("add_pet_photo")} />
        </div>
        {photoCheck === "checking" && <p className="photo-state" role="status">{t("photo_checking")}</p>}
        {photoCheck === "ok" && <p className="photo-state ok" role="status">{t("photo_ok")}</p>}
        {crop && (
          <div className="crop-note">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={useCrop ? crop.url : photo.preview} alt="" width="96" height="72" />
            <div>
              <p>{t("crop_note")}</p>
              <button type="button" className="btn small" onClick={() => setUseCrop((v) => !v)}>{useCrop ? t("crop_off") : t("crop_on")}</button>
            </div>
          </div>
        )}
        {photoDebug && <pre style={{ fontSize: 11, whiteSpace: "pre-wrap", margin: "8px 0" }}>{`focus=${JSON.stringify(photoDebug.focus)} ${photoDebug.verdict} animal=${photoDebug.animal.toFixed(2)} species=${photoDebug.species.toFixed(2)} strong=${photoDebug.strong} detail=${photoDebug.detail}\n` + photoDebug.views.map((v) => v.join(",")).join(" | ")}</pre>}
        {photoWarn && <p className="photo-warn" role="status">{t(photoCheck === "blocked" ? "photo_blocked" : "photo_not_animal")}</p>}
        {(photoCheck === "unknown" || photoCheck === "warn") && (
          <label className="photo-confirm">
            <input type="checkbox" checked={photoOk} onChange={(e) => setPhotoOk(e.target.checked)} />
            <span>{t(photoCheck === "warn" ? "photo_confirm_warn" : "photo_confirm")}</span>
          </label>
        )}
        <span className="hint">{t("photo_hint")}</span>
      </section>

      <section className="panel">
        <h3>{t("pet_info")}</h3>
        <div className="grid2">
          <label className="f">{t("pet_name")} <span className="hint">{t("pet_name_hint")}</span>
            <input id="name" type="text" maxLength={40} value={f.name} onChange={set("name")} />
          </label>
          <label className={`f${bad === "fur" ? " bad" : ""}`}>{t("color")} <span className="req">*</span>
            <select id="fur" value={f.fur} onChange={(e) => { set("fur")(e); if (bad === "fur") setBad(""); }} aria-invalid={bad === "fur" || undefined}>
              <option value="" disabled>{t("choose_color")}</option>
              {Object.entries(FUR).map(([k, v]) => <option key={k} value={k}>{furName(k)}</option>)}
            </select>
          </label>
        </div>
        {BREEDS[speciesGroup(f)] && (
          <label className="f">{t("breed")} <span className="hint">{t("breed_hint")}</span>
            <select id="breed" value={BREEDS[speciesGroup(f)][f.breed] ? f.breed : ""} onChange={set("breed")}>
              <option value="">{t("breed_unknown")}</option>
              {Object.keys(BREEDS[speciesGroup(f)]).map((k) => <option key={k} value={k}>{breedName(speciesGroup(f), k)}</option>)}
            </select>
          </label>
        )}
        <div className="f-group">
          <span className="f-label">{t(f.status === "lost" ? "when_lost" : "when_found")}</span>
          <WhenPicker id="happened_at" value={f.happened_at} onChange={(v) => pick("happened_at", v)} />
        </div>
        <div className="f-group">
          <span className="f-label">{t(f.status === "lost" ? "pin_lost" : "pin_found")} <span className="hint">{t("pin_hint")}</span></span>
          <LocationPicker value={loc} color={f.status === "lost" ? "#e0475a" : "#1f9468"}
            onChange={(v) => { setLoc(v); if (v) setF((s) => ({ ...s, area: nearestArea(v.lat, v.lng) })); }} />
          {f.status === "lost" && <span className="hint">{t("pin_lost_note")}</span>}
        </div>
        <div className="f-group">
          <span className="f-label">{t(f.status === "lost" ? "place_photo_lost" : "place_photo_found")} <span className="hint">{t("place_photo_hint")}</span></span>
          <ImagePicker id="place_photo" value={placePhoto} onChange={setPlacePhoto} label={t("take_place_photo")} compact />
        </div>
        <label className={`f${bad === "area" ? " bad" : ""}`}>{t(f.status === "lost" ? "area_lost" : "area_found")} <span className="req">*</span> <span className="hint">{loc ? t("area_auto") : t("area_req_hint")}</span>
          <select id="area" value={f.area} onChange={(e) => { set("area")(e); if (bad === "area") setBad(""); }} aria-invalid={bad === "area" || undefined}>
            <option value="" disabled>{t("choose_area")}</option>
            {Object.keys(AREAS).map((k) => <option key={k} value={k}>{areaName(k)}</option>)}
          </select>
        </label>
        <label className="f">{t("features")} <span className="req">*</span> <span className="hint">{t(f.status === "lost" ? "features_hint_lost" : "features_hint_found")}</span>
          <textarea id="description" maxLength={300} value={f.description} onChange={set("description")} aria-invalid={(bad === "description" && !f.description.trim()) || undefined} />
          <span className="hint" style={{ justifySelf: "end" }}>{f.description.length}/300</span>
        </label>
        {f.status === "lost" && (
          <label className="f">{t("reward")} <span className="hint">{t("optional")}</span>
            <input id="reward" type="text" placeholder={t("reward_ph")} maxLength={20} value={f.reward} onChange={set("reward")} />
          </label>
        )}
      </section>

      <section className="panel">
        <h3>{t("contact")}</h3>
        <div className="grid2">
          <label className="f">{t("contact_name")} <span className="hint">{t("optional")}</span>
            <input id="contact_name" type="text" maxLength={60} autoComplete="name" value={f.contact_name} onChange={set("contact_name")} />
          </label>
          <label className="f">{t("phone")} <span className="req">*</span>
            <input id="phone" type="tel" placeholder="08x-xxx-xxxx" maxLength={15} autoComplete="tel" value={f.phone} onChange={set("phone")} aria-invalid={bad === "phone" || undefined} />
          </label>
        </div>
        <label className="f">LINE ID <span className="hint">{t("optional")}</span>
          <input id="line_id" type="text" maxLength={40} value={f.line_id} onChange={set("line_id")} />
        </label>
        <span className="hint">{t("contact_hint")}</span>
      </section>

      <div className="submit-bar">
        {err && <div className="notice error" role="alert" style={{ margin: 0 }}>{err}</div>}
        <p className="consent">{t("consent_a")}<Link href="/privacy" target="_blank">{t("privacy_policy")}</Link>{t("consent_b")}</p>
        <button className="btn warm block big" type="submit" disabled={!!step}>{step || t(f.status === "lost" ? "submit_lost" : "submit_found")}</button>
      </div>
    </form>
  );
}
