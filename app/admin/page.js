"use client";
import { useCallback, useRef, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PetPhoto } from "@/components/PetAvatar";
import SetupNotice from "@/components/SetupNotice";
import ImagePicker from "@/components/ImagePicker";
import { useToast } from "@/components/Toast";
import {
  supabase, isConfigured, subscribePosts, adminListPosts, adminUpdatePost,
  adminDeletePost, adminDeletePosts, adminUnusedPhotos, adminRemovePhotos, postPhotos, adminDeleteSighting, adminShowSighting, adminDeleteReport, adminHeldPhotos, adminReviewPlace, uploadPhoto,
} from "@/lib/supabase";
import { AREAS, FUR, STATUS, areaName, petTitle, safePhoto, timeAgo } from "@/lib/data";
import TimeAgo from "@/components/TimeAgo";
import { enableAdminPush } from "@/lib/push-client";

export default function AdminPage() {
  const [session, setSession] = useState(undefined);
  const [isAdmin, setIsAdmin] = useState(null);

  useEffect(() => {
    if (!isConfigured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setIsAdmin(null); return; }
    supabase.rpc("is_admin").then(({ data, error }) => setIsAdmin(error ? false : !!data));
  }, [session]);

  if (!isConfigured) return <SetupNotice />;
  if (session === undefined || (session && isAdmin === null)) return <div className="empty">กำลังตรวจสอบสิทธิ์…</div>;
  if (!session) return <Login />;
  if (!isAdmin) return <NotAdmin />;
  return <Dashboard email={session.user.email} />;
}

// หน้าเข้าสู่ระบบ: ไม่บอกข้อมูลระบบหลังบ้าน ไม่บอกว่าผิดที่อีเมลหรือรหัส และพักการลองเมื่อผิดหลายครั้ง
function Login() {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const fails = useRef(0);
  const lockUntil = useRef(0);
  async function onSubmit(e) {
    e.preventDefault();
    const wait = Math.ceil((lockUntil.current - Date.now()) / 1000);
    if (wait > 0) return setErr(`ลองใหม่ได้ในอีก ${wait} วินาที`);
    setBusy(true); setErr("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw });
    if (error) {
      fails.current += 1;
      if (fails.current >= 5) { lockUntil.current = Date.now() + 60_000 * Math.min(fails.current - 4, 10); }
      setErr("เข้าสู่ระบบไม่สำเร็จ");
      setPw("");
    } else fails.current = 0;
    setBusy(false);
  }
  return (
    <form className="login panel" onSubmit={onSubmit} autoComplete="on">
      <h2 className="page-title" style={{ fontSize: 24 }}>เข้าสู่ระบบ</h2>
      <label className="f">อีเมล<input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="f">รหัสผ่าน<input id="password" type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      {err && <div className="err" role="alert">{err}</div>}
      <button className="btn primary" disabled={busy}>{busy ? "กำลังตรวจสอบ…" : "เข้าสู่ระบบ"}</button>
    </form>
  );
}

function NotAdmin() {
  return (
    <div className="login panel">
      <h2 className="page-title" style={{ fontSize: 22 }}>ไม่มีสิทธิ์เข้าถึงหน้านี้</h2>
      <button className="btn" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button>
    </div>
  );
}

const FILTERS = [
  ["all", "ทั้งหมด"], ["lost", "ตามหา"], ["found", "มีคนพบ"], ["home", "กลับบ้านแล้ว"],
  ["hidden", "ซ่อนอยู่"], ["reported", "ถูกรายงาน"],
];

function Dashboard({ email }) {
  const [posts, setPosts] = useState(null);
  const [err, setErr] = useState(null);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(null);
  const [confirmDel, setConfirmDel] = useState(null);
  const [bulk, setBulk] = useState(null); // รายการที่กำลังจะลบทั้งหมด (จำไว้ตอนกดปุ่ม)
  const [unused, setUnused] = useState(0);      // ไฟล์รูปที่ไม่มีประกาศใช้แล้ว
  const [cleaning, setCleaning] = useState(""); // "" | "ask" | "busy"
  const [toast, show] = useToast();

  const checkUnused = useCallback(() => adminUnusedPhotos().then((a) => setUnused(a.length)).catch(() => setUnused(0)), []);
  useEffect(() => { checkUnused(); }, [checkUnused]);
  // ลบประกาศแล้วลบไฟล์รูปตาม ถ้าลบรูปไม่สำเร็จต้องบอก ไม่เงียบ
  async function removeWithPhotos(list, del) {
    await del();
    const urls = list.flatMap(postPhotos);
    if (!urls.length) return "";
    try { await adminRemovePhotos(urls); return " พร้อมไฟล์รูป"; }
    catch { return " แต่ไฟล์รูปยังไม่ถูกลบ"; }
    finally { checkUnused(); }
  }

  const load = useCallback(() => Promise.all([adminListPosts(), adminHeldPhotos()]).then(([d, held]) => { setPosts(d.map((p) => ({ ...p, held_place: held[p.id] ?? null }))); setErr(null); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); return subscribePosts(load); }, [load]);

  const counts = useMemo(() => {
    const c = { all: 0, lost: 0, found: 0, home: 0, hidden: 0, reported: 0 };
    (posts ?? []).forEach((p) => {
      c.all++; c[p.status]++;
      if (p.hidden) c.hidden++;
      if (p.reports?.length) c.reported++;
    });
    return c;
  }, [posts]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (posts ?? []).filter((p) => {
      if (filter === "hidden" && !p.hidden) return false;
      if (filter === "reported" && !p.reports?.length) return false;
      if (["lost", "found", "home"].includes(filter) && p.status !== filter) return false;
      return !s || [p.name, p.description, p.contact_name, p.phone, p.line_id, areaName(p.area)].join(" ").toLowerCase().includes(s);
    });
  }, [posts, filter, q]);

  async function act(fn, msg) {
    try { await fn(); await load(); if (msg) show(msg); } catch (e) { show(e.message); }
  }

  function exportCsv() {
    const cols = ["created_at", "status", "species", "name", "fur", "area", "description", "contact_name", "phone", "line_id", "reward", "hidden", "sightings", "reports", "photo_url", "id"];
    // กัน CSV injection: ช่องที่ขึ้นต้นด้วย = + - @ จะไม่ถูก Excel มองเป็นสูตร
    const esc = (v) => {
      let t = String(v ?? "");
      if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
      return `"${t.replace(/"/g, '""')}"`;
    };
    const lines = [cols.join(",")].concat((posts ?? []).map((p) => cols.map((c) =>
      esc(c === "sightings" ? p.sightings?.length : c === "reports" ? p.reports?.length : c === "area" ? areaName(p.area) : p[c])
    ).join(",")));
    const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tamha-nong-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const cur = posts?.find((p) => p.id === editing);

  return (
    <>
      <div className="admin-head">
        <div>
          <h2 className="page-title">จัดการประกาศ</h2>
          <span className="meta">เข้าสู่ระบบในชื่อ {email}</span>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn small primary" onClick={async () => {
            try {
              const r = await enableAdminPush();
              show(r === "on" ? "เครื่องนี้จะได้รับแจ้งเตือนเมื่อมีประกาศใหม่หรือมีคนแจ้งโพสต์" : r === "denied" ? "การแจ้งเตือนถูกปิดอยู่ เปิดได้ที่การตั้งค่าเบราว์เซอร์" : "ยังไม่ได้อนุญาตการแจ้งเตือน");
            } catch (e) { show("เปิดแจ้งเตือนไม่สำเร็จ: " + e.message); }
          }}>แจ้งเตือนเข้ามือถือนี้</button>
          <button className="btn small" onClick={exportCsv} disabled={!posts?.length}>ดาวน์โหลด CSV</button>
          <Link href="/" className="btn small">ดูหน้าเว็บ</Link>
          <button className="btn small" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button>
        </div>
      </div>

      <div className="kpis">
        {FILTERS.map(([k, label]) => (
          <button key={k} className={`kpi${k === "reported" && counts.reported ? " alert" : ""}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            <b>{posts ? counts[k] : "–"}</b><span>{label}</span>
          </button>
        ))}
      </div>

      <div className="search" style={{ marginBottom: 14 }}>
        <input id="admin-q" type="search" placeholder="ค้นหา: ชื่อน้อง, ชื่อผู้ติดต่อ, เบอร์, LINE, พื้นที่" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" />
      </div>

      {shown.length > 0 && (
        <div className="bulk-bar">
          <span className="meta">แสดงอยู่ {shown.length} ประกาศ</span>
          <button className="btn small danger" onClick={() => setBulk(shown)}>
            {filter === "all" && !q.trim() ? "ลบทั้งหมด" : "ลบที่แสดงอยู่ทั้งหมด"} ({shown.length})
          </button>
        </div>
      )}

      {unused > 0 && (
        <div className="bulk-bar unused-bar">
          <span>มีไฟล์รูปค้าง <b>{unused >= 1000 ? "1,000+" : unused}</b> ไฟล์ ไม่มีประกาศไหนใช้แล้ว</span>
          <span className="unused-acts">
            {cleaning && <button className="btn small" disabled={cleaning === "busy"} onClick={() => setCleaning("")}>ยกเลิก</button>}
            <button className="btn small danger" disabled={cleaning === "busy"} onClick={async () => {
              if (!cleaning) return setCleaning("ask");
              setCleaning("busy");
              try { show(`ลบรูปค้างแล้ว ${await adminRemovePhotos()} ไฟล์`); } catch (e) { show(e.message); }
              setCleaning(""); checkUnused();
            }}>{cleaning === "busy" ? "กำลังลบ…" : cleaning ? "ยืนยันลบ กู้คืนไม่ได้" : "ลบรูปค้าง"}</button>
          </span>
        </div>
      )}

      {err && <div className="notice error">{err}</div>}
      {!posts && !err && <div className="empty">กำลังโหลด…</div>}
      {posts && !shown.length && <div className="empty">ไม่มีประกาศในหมวดนี้</div>}

      <div className="rows">
        {shown.map((p) => (
          <div key={p.id} className={`row${p.hidden ? " hidden-post" : ""}`}>
            <div className="th"><PetPhoto post={p} size={52} /></div>
            <div className="main">
              <strong>
                {petTitle(p)}
                {p.hidden && <span className="pill muted" style={{ marginLeft: 6 }}>{p.pending ? "รอตรวจ" : "ซ่อน"}</span>}
                {p.sightings?.some((s) => s.hidden) && <span className="flag">รูปเห็นน้องรอตรวจ</span>}
                {p.held_place && <span className="flag">รูปสถานที่รอตรวจ</span>}
                {p.reports?.length > 0 && <span className="flag">รายงาน {p.reports.length}</span>}
              </strong>
              <span className="meta">{areaName(p.area)} · <TimeAgo iso={p.created_at} /> · เห็น {p.sightings?.length ?? 0} ครั้ง</span>
            </div>
            <div className="who">
              <div>{p.contact_name || <span className="meta">ไม่ระบุชื่อ</span>}</div>
              <div className="meta">{p.phone}{p.line_id ? ` · LINE ${p.line_id}` : ""}</div>
            </div>
            <div className="acts">
              <select aria-label="สถานะ" value={p.status} onChange={(e) => act(() => adminUpdatePost(p.id, { status: e.target.value }), "เปลี่ยนสถานะแล้ว")}>
                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="btn small" onClick={() => setEditing(p.id)}>แก้ไข</button>
              <button className="btn small" onClick={() => act(() => adminUpdatePost(p.id, { hidden: !p.hidden }), p.hidden ? "แสดงประกาศแล้ว" : "ซ่อนประกาศแล้ว")}>{p.hidden ? "แสดง" : "ซ่อน"}</button>
              {confirmDel === p.id ? (
                <>
                  <button className="btn small danger" onClick={() => { setConfirmDel(null); act(async () => show("ลบประกาศแล้ว" + await removeWithPhotos([p], () => adminDeletePost(p.id)))); }}>ยืนยันลบ</button>
                  <button className="btn small ghost" onClick={() => setConfirmDel(null)}>ยกเลิก</button>
                </>
              ) : (
                <button className="btn small danger" onClick={() => setConfirmDel(p.id)}>ลบ</button>
              )}
            </div>
          </div>
        ))}
      </div>

      {bulk && (
        <BulkDelete
          items={bulk}
          onCsv={exportCsv}
          onClose={() => setBulk(null)}
          onConfirm={async () => {
            try {
              let n = 0;
              const tail = await removeWithPhotos(bulk, async () => { n = await adminDeletePosts(bulk.map((p) => p.id)); });
              show(`ลบแล้ว ${n} ประกาศ${tail}`);
            }
            catch (e) { show(e.message); }
            setBulk(null);
            await load();
          }}
        />
      )}
      {cur && (
        <Editor
          key={cur.id}
          post={cur}
          onClose={() => setEditing(null)}
          onSave={(patch) => act(() => adminUpdatePost(cur.id, patch), "บันทึกแล้ว")}
          onPhoto={(blob) => act(async () => adminUpdatePost(cur.id, { photo_url: blob ? await uploadPhoto(blob) : null }), blob ? "เปลี่ยนรูปแล้ว" : "เอารูปออกแล้ว")}
          onDeleteSighting={(sid) => act(() => adminDeleteSighting(sid), "ลบข้อมูลการพบเห็นแล้ว")}
          onShowSighting={(sid) => act(() => adminShowSighting(sid), "แสดงการพบเห็นแล้ว")}
          onReviewPlace={(ok) => act(() => adminReviewPlace(cur.id, ok), ok ? "แสดงรูปสถานที่แล้ว" : "ลบรูปสถานที่แล้ว")}
          onDeleteReport={(rid) => act(() => adminDeleteReport(rid), "ปิดรายงานแล้ว")}
        />
      )}
      {toast}
    </>
  );
}

// ลบหลายประกาศ: ต้องพิมพ์คำยืนยันก่อน เพราะกู้คืนไม่ได้
const CONFIRM_WORD = "ลบทั้งหมด";
function BulkDelete({ items, onCsv, onClose, onConfirm }) {
  const ref = useRef(null);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="bulk-dlg" aria-labelledby="bulk-t" onCancel={(e) => { if (busy) e.preventDefault(); }} onClose={onClose}>
      <form onSubmit={async (e) => { e.preventDefault(); if (word.trim() !== CONFIRM_WORD || busy) return; setBusy(true); await onConfirm(); }}>
        <h3 id="bulk-t">ลบ {items.length} ประกาศ?</h3>
        <p>ลบแล้ว<b>กู้คืนไม่ได้</b> ไฟล์รูป การแจ้งว่าเห็น และรายงานของประกาศเหล่านี้จะหายไปด้วย</p>
        <ul>
          {items.slice(0, 5).map((p) => <li key={p.id}>{petTitle(p)} <span className="meta">{areaName(p.area)} · {STATUS[p.status]}</span></li>)}
          {items.length > 5 && <li className="meta">และอีก {items.length - 5} ประกาศ</li>}
        </ul>
        <button type="button" className="btn small" onClick={onCsv}>ดาวน์โหลด CSV เก็บไว้ก่อน</button>
        <label className="f">พิมพ์ “{CONFIRM_WORD}” เพื่อยืนยัน
          <input id="bulk-word" type="text" autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} />
        </label>
        <div className="bulk-acts">
          <button type="button" className="btn" disabled={busy} onClick={() => ref.current?.close()}>ยกเลิก</button>
          <button className="btn bulk-go" disabled={busy || word.trim() !== CONFIRM_WORD}>{busy ? "กำลังลบ…" : `ลบ ${items.length} ประกาศ`}</button>
        </div>
      </form>
    </dialog>
  );
}

function Editor({ post, onClose, onSave, onPhoto, onDeleteSighting, onShowSighting, onReviewPlace, onDeleteReport }) {
  const [newPhoto, setNewPhoto] = useState(null);
  const [uploading, setUploading] = useState(false);
  const fields = ["name", "status", "species", "species_other", "fur", "area", "description", "reward", "contact_name", "phone", "line_id"];
  const [f, setF] = useState(() => Object.fromEntries(fields.map((k) => [k, post[k] ?? ""])));
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function save(e) {
    e.preventDefault();
    const patch = Object.fromEntries(fields.map((k) => [k, typeof f[k] === "string" && f[k].trim() === "" && !["description", "phone"].includes(k) ? null : f[k]]));
    onSave(patch);
  }

  return (
    <div className="drawer" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="sheet" onSubmit={save} role="dialog" aria-label="แก้ไขประกาศ">
        <div className="sheet-head">
          <h3>แก้ไขประกาศ</h3>
          <button type="button" className="btn small" onClick={onClose}>ปิด</button>
        </div>
        <section className="panel">
          <h3>รูปประกาศ</h3>
          {newPhoto ? (
            <>
              <ImagePicker id="e-photo" value={newPhoto} onChange={setNewPhoto} label="เลือกรูปใหม่" />
              <button type="button" className="btn primary" disabled={uploading}
                onClick={async () => { setUploading(true); await onPhoto(newPhoto.blob); setUploading(false); setNewPhoto(null); }}>
                {uploading ? "กำลังอัปโหลด…" : "ใช้รูปนี้"}
              </button>
            </>
          ) : (
            <>
              <div className="photo" style={{ borderRadius: 14 }}><PetPhoto post={post} size={150} /></div>
              <ImagePicker id="e-photo" value={null} onChange={setNewPhoto} label={post.photo_url ? "เปลี่ยนรูป" : "เพิ่มรูป"} compact />
              {post.photo_url && <button type="button" className="btn small danger" onClick={() => onPhoto(null)}>เอารูปออก (ใช้ภาพการ์ตูนแทน)</button>}
            </>
          )}
        </section>
        {safePhoto(post.held_place) && (
          <section className="panel">
            <h3>รูปสถานที่รอตรวจ</h3>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={safePhoto(post.held_place)} alt="รูปสถานที่ที่รอตรวจ" referrerPolicy="no-referrer" style={{ maxWidth: "100%", maxHeight: 320, objectFit: "contain" }} />
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" className="btn small" onClick={() => onReviewPlace(true)}>แสดง</button>
              <button type="button" className="btn small danger" onClick={() => onReviewPlace(false)}>ลบรูปนี้</button>
            </div>
          </section>
        )}
        <div className="meta">ลงประกาศ {new Date(post.created_at).toLocaleString("th-TH")} · <Link href={`/p/${post.id}`} style={{ color: "var(--sea)" }}>เปิดหน้าประกาศ</Link></div>

        <section className="panel">
          <div className="grid2">
            <label className="f">สถานะ<select id="e-status" value={f.status} onChange={set("status")}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="f">ชนิด<select id="e-species" value={f.species} onChange={set("species")}><option value="dog">สุนัข</option><option value="cat">แมว</option><option value="other">อื่นๆ</option></select></label>
            {f.species === "other" && <label className="f">เป็นสัตว์อะไร<input id="e-sother" type="text" maxLength={30} value={f.species_other} onChange={set("species_other")} /></label>}
            <label className="f">ชื่อน้อง<input id="e-name" type="text" maxLength={40} value={f.name} onChange={set("name")} /></label>
            <label className="f">สี<select id="e-fur" value={f.fur} onChange={set("fur")}>{Object.entries(FUR).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></label>
          </div>
          <label className="f">พื้นที่<select id="e-area" value={f.area} onChange={set("area")}>{Object.entries(AREAS).map(([k, a]) => <option key={k} value={k}>{a.n}</option>)}</select></label>
          <label className="f">ลักษณะเด่น<textarea id="e-desc" maxLength={300} value={f.description} onChange={set("description")} /></label>
          <label className="f">ค่าตอบแทน<input id="e-reward" type="text" maxLength={20} value={f.reward} onChange={set("reward")} /></label>
        </section>

        <section className="panel">
          <h3>ข้อมูลผู้ประกาศ</h3>
          <div className="grid2">
            <label className="f">ชื่อผู้ติดต่อ<input id="e-cname" type="text" maxLength={60} value={f.contact_name} onChange={set("contact_name")} /></label>
            <label className="f">เบอร์โทร<input id="e-phone" type="tel" maxLength={15} value={f.phone} onChange={set("phone")} /></label>
          </div>
          <label className="f">LINE ID<input id="e-line" type="text" maxLength={40} value={f.line_id} onChange={set("line_id")} /></label>
        </section>

        <button className="btn primary">บันทึกการแก้ไข</button>

        {post.reports?.length > 0 && (
          <section className="panel">
            <h3>รายงานจากผู้ใช้ ({post.reports.length})</h3>
            {post.reports.map((r) => (
              <div key={r.id} className="contact-line">
                <span>{r.reason} <span className="meta">· <TimeAgo iso={r.created_at} /></span></span>
                <button type="button" className="btn small" onClick={() => onDeleteReport(r.id)}>ปิดรายงาน</button>
              </div>
            ))}
          </section>
        )}

        <section className="panel">
          <h3>การแจ้งว่าเห็น ({post.sightings?.length ?? 0})</h3>
          {post.sightings?.length ? post.sightings.map((s) => (
            <div key={s.id} className="contact-line">
              <span>{s.hidden && <span className="pill muted">รอตรวจ</span>} {s.note || "แจ้งว่าเห็น"} <span className="meta">· {areaName(s.area)} · <TimeAgo iso={s.created_at} /></span>
                {safePhoto(s.photo_url) && <> · <a href={safePhoto(s.photo_url)} target="_blank" rel="noopener noreferrer" style={{ color: "var(--sea)" }}>ดูรูป</a></>}
              </span>
              <span style={{ display: "flex", gap: 6 }}>
                {s.hidden && <button type="button" className="btn small" onClick={() => onShowSighting(s.id)}>แสดง</button>}
                <button type="button" className="btn small danger" onClick={() => onDeleteSighting(s.id)}>ลบ</button>
              </span>
            </div>
          )) : <span className="meta">ยังไม่มี</span>}
        </section>
      </form>
    </div>
  );
}
