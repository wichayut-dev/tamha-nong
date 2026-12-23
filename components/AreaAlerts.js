"use client";
// ส่วนบนของกระดิ่ง: กดปุ่มเดียวรับแจ้งเตือนทั้งเกาะ หรือเลือกเฉพาะพื้นที่ (ไม่ต้องมีบัญชี)
import { useEffect, useState } from "react";
import { AREAS, areaName } from "@/lib/data";
import { isIos, isStandalone, pushSupported, savedAreas, setAreaAlerts } from "@/lib/push-client";
import { t } from "@/lib/i18n";

export default function AreaAlerts({ onChange }) {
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
      if (r === "on" || (r === "off" && !list.length)) { setSaved(list); onChange?.(list.length > 0); setMsg(t(list.length ? "aa_saved" : "aa_stopped")); }
      else { setPick(saved); setMsg(t(r === "denied" ? "push_denied" : "push_err")); }
    } catch (e) {
      console.error("[tamha-nong] area alerts:", e);
      setMsg(t("push_err"));
    } finally {
      setBusy(false);
    }
  }

  const on = saved.length > 0;
  const okMsg = msg === t("aa_saved") || msg === t("aa_stopped");
  return (
    <div className={`area-alerts in-bell${on ? " on" : ""}`}>
      {on ? (
        <div className="ab-on">
          <span>{t("bn_on")} <b>{saved.length === all.length ? t("aa_whole") : saved.map(areaName).join(", ")}</b></span>
          {!open && <button type="button" className="ab-link" onClick={() => setOpen(true)}>{t("aa_edit")}</button>}
        </div>
      ) : (
        <>
          <p className="ab-why">{t("bn_why")}</p>
          {support === "ok" && !open && (
            <>
              <button type="button" className="btn primary block" onClick={() => toggle("*")} disabled={busy}>{busy ? t("sending") : t("bn_all")}</button>
              <button type="button" className="ab-link" onClick={() => setOpen(true)}>{t("bn_some")}</button>
            </>
          )}
          {support === "ios" && <p className="hint">{t("push_ios")}</p>}
          {support === "no" && <p className="hint">{t("push_unsupported")}</p>}
        </>
      )}
      {msg && !busy && <p className={"hint" + (okMsg ? " ok" : " err")} role="status">{msg}</p>}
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
        </div>
      )}
    </div>
  );
}
