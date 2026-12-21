"use client";
// รับแจ้งเตือนเข้ามือถือเมื่อมีน้องหายในพื้นที่ที่เลือก (ไม่ต้องมีบัญชี)
import { useEffect, useState } from "react";
import { AREAS, areaName } from "@/lib/data";
import { isIos, isStandalone, pushSupported, savedAreas, setAreaAlerts } from "@/lib/push-client";
import { t } from "@/lib/i18n";

export default function AreaAlerts() {
  const [saved, setSaved] = useState([]);
  const [pick, setPick] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [support, setSupport] = useState("ok");

  useEffect(() => {
    const s = savedAreas();
    setSaved(s);
    setPick(s);
    if (!pushSupported()) setSupport(isIos() && !isStandalone() ? "ios" : "no");
  }, []);

  // กดเลือกแล้วบันทึกทันที ไม่ต้องกดปุ่มบันทึก (เรียกในจังหวะที่กด เบราว์เซอร์จึงยอมให้ขออนุญาตแจ้งเตือน)
  const all = Object.keys(AREAS);
  const toggle = (k) => {
    const next = k === "*" ? (pick.length === all.length ? [] : all) : (pick.includes(k) ? pick.filter((x) => x !== k) : [...pick, k]);
    setPick(next);
    save(next);
  };

  async function save(list) {
    setBusy(true);
    setMsg("");
    try {
      const r = await setAreaAlerts(list);
      if (r === "on" || (r === "off" && !list.length)) { setSaved(list); setMsg(t(list.length ? "aa_saved" : "aa_stopped")); }
      else { setPick(saved); setMsg(t(r === "denied" ? "push_denied" : "push_err")); }
    } catch (e) {
      console.error("[tamha-nong] area alerts:", e);
      setMsg(t("push_err"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="area-alerts">
      <div className="aa-row">
        <svg className="aa-ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 20a2 2 0 0 0 4 0" />
        </svg>
        <p>
          {saved.length
            ? t("aa_on", { areas: saved.length === Object.keys(AREAS).length ? t("aa_whole") : saved.map(areaName).join(", ") })
            : t("aa_title")}
        </p>
        {!open && support === "ok" && (
          <button type="button" className="btn small" onClick={() => setOpen(true)} aria-expanded={open}>
            {saved.length ? t("aa_edit") : t("aa_pick")}
          </button>
        )}
      </div>
      {support === "ios" && <p className="hint">{t("push_ios")}</p>}
      {support === "no" && <p className="hint">{t("push_unsupported")}</p>}
      {open && (
        <div className="aa-pick">
          <div className="aa-areas" role="group" aria-label={t("aa_pick")}>
            <button type="button" className="chip aa-all" aria-pressed={pick.length === Object.keys(AREAS).length}
              onClick={() => toggle("*")}>
              {t("aa_all")}
            </button>
            {Object.keys(AREAS).map((k) => (
              <button key={k} type="button" className="chip" aria-pressed={pick.includes(k)} onClick={() => toggle(k)}>
                {areaName(k)}
              </button>
            ))}
          </div>
          <div className="aa-act">
            {saved.length > 0 && (
              <button type="button" className="btn small ghost" onClick={() => { setPick([]); save([]); }} disabled={busy}>{t("aa_off")}</button>
            )}
            <button type="button" className="btn small" onClick={() => { setOpen(false); setMsg(""); }}>{t("aa_done")}</button>
          </div>
          {msg && <p className={"hint" + (msg === t("aa_saved") || msg === t("aa_stopped") ? "" : " err")} role="status">{busy ? t("sending") : msg}</p>}
        </div>
      )}
    </div>
  );
}
