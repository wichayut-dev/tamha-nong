import Link from "next/link";
import Tr from "./Tr";
import { PetPhoto } from "./PetAvatar";
import { STATUS, thumbPhoto, areaName, eventAt, eventVerb, isSample, petTitle, lineUrl, rewardText, postBreed, furName, speciesName } from "@/lib/data";
import TimeAgo from "./TimeAgo";
import { t } from "@/lib/i18n";

// การ์ดประกาศแบบใบปลิว: ป้าย หาย/เจอ รูป ชื่อ สายพันธุ์ พื้นที่ ค่าตอบแทน แล้วแถบเบอร์โทรฉีกได้ด้านล่าง
export default function PetCard({ post }) {
  const seen = post.sightings?.[0]?.count ?? 0;
  const href = `/p/${post.id}`;
  const src = thumbPhoto(post);
  const line = lineUrl(post.line_id);
  const breed = postBreed(post);
  const fur = furName(post.fur);
  const whereLabel = t(post.status === "lost" ? "loc_lost" : post.status === "found" ? "loc_found" : "loc_home");
  const bandText = t(post.status === "lost" ? "band_lost" : post.status === "found" ? "band_found" : "band_home");
  const furTxt = String(fur).replace(/^สี/, "").trim();
  const breedTxt = breed || speciesName(post);
  const digits = String(post.phone ?? "").replace(/\D/g, "");
  const phoneShown = digits.length === 10 ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}` : digits.length === 9 ? `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}` : post.phone;
  return (
    <article className={`pcard ${post.status}`}>
      <span className="pc-pin" aria-hidden="true" />
      <div className="pc-band"><span>{bandText}</span></div>
      <Link href={href} className="pc-photo" tabIndex={-1} aria-hidden="true">
        {src && <span className="pc-blur" style={{ backgroundImage: `url("${src}")` }} />}
        <PetPhoto post={post} size={96} thumb />
        <span className="pc-status">{STATUS[post.status]}</span>
        {isSample(post) && <span className="pc-sample">{t("sample")}</span>}
      </Link>
      <div className="pc-body">
        <h3><b>{t("lbl_name")} :</b> <Link href={href}>{post.name ? <Tr>{post.name}</Tr> : t("name_unknown")}</Link></h3>
        <div className="pc-pills">
          {Number.isFinite(post._km) && <span className="pill-km">{t("km_away", { d: post._km < 10 ? post._km.toFixed(1) : Math.round(post._km) })}</span>}
          {eventVerb(post) && <span className="pill-time">{eventVerb(post)} <TimeAgo iso={eventAt(post)} /></span>}
          {seen > 0 && post.status !== "home" && <span className="pill-seen">{t("card_seen", { n: seen })}</span>}
        </div>
        {breedTxt && <div className="pc-meta"><span><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="10" r="2.1" /><circle cx="10" cy="5.8" r="2.1" /><circle cx="14" cy="5.8" r="2.1" /><circle cx="18" cy="10" r="2.1" /><path d="M12 11c-3 0-6 4-6 6.5C6 19 7 20 8.5 20c1.3 0 2.2-.8 3.5-.8s2.2.8 3.5.8c1.5 0 2.5-1 2.5-2.5C18 15 15 11 12 11Z" /></svg><b>{t("lbl_breed")} :</b> <Tr>{breedTxt}</Tr></span></div>}
        {furTxt && <div className="pc-meta"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 1.5-2-.6-1.2.2-2.5 1.6-2.5H17a4 4 0 0 0 4-4c0-5-4-9.5-9-9.5Z" /><circle cx="7.5" cy="11" r="1" fill="currentColor" /><circle cx="10" cy="7" r="1" fill="currentColor" /><circle cx="15" cy="7.5" r="1" fill="currentColor" /></svg><b>{t("lbl_color")} :</b> <Tr>{furTxt}</Tr></span></div>}
        <div className="pc-meta">
          <span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z" /><circle cx="12" cy="10" r="2.2" /></svg>
            <b>{whereLabel} :</b> {areaName(post.area)}
          </span>
        </div>
        {post.reward && post.status === "lost" && <div className="pc-reward"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="8" width="18" height="4" /><path d="M5 12v9h14v-9M12 8v13M12 8c-2-4-6-3-5 0M12 8c2-4 6-3 5 0" /></svg>{t("card_reward", { r: "" }).trim()} <Tr>{rewardText(post.reward)}</Tr></div>}
      </div>
      <div className="pc-foot">
        {post.status === "home" ? <p className="pc-safe">{t("safe_home")}</p> : (<>
        <a className="pc-phone" href={`tel:${post.phone}`}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1Z" /></svg>
          {t("call")} {phoneShown}
        </a>
        {line && (
          <a className="pc-line" href={line} target="_blank" rel="noopener noreferrer" aria-label={`LINE ${post.line_id}`}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3C6.5 3 2 6.6 2 11c0 3.9 3.5 7.2 8.3 7.9.3.1.8.2.9.5.1.3.1.7 0 1l-.1.9c0 .3-.2 1 .9.5 1.1-.5 6-3.5 8.2-6.1C21.6 14.3 22 12.7 22 11c0-4.4-4.5-8-10-8Zm-3.6 10.3H6.4a.5.5 0 0 1-.5-.5V8.7a.5.5 0 0 1 1 0v3.6h1.5a.5.5 0 0 1 0 1Zm1.6-.5a.5.5 0 0 1-1 0V8.7a.5.5 0 0 1 1 0Zm4.6 0a.5.5 0 0 1-.9.3l-2-2.8v2.5a.5.5 0 0 1-1 0V8.7a.5.5 0 0 1 .9-.3l2 2.8V8.7a.5.5 0 0 1 1 0Zm3.3-2.6a.5.5 0 0 1 0 1h-1.5v1h1.5a.5.5 0 0 1 0 1h-2a.5.5 0 0 1-.5-.5V8.7c0-.3.2-.5.5-.5h2a.5.5 0 0 1 0 1h-1.5v1Z"/></svg>
            LINE
          </a>
        )}
        </>)}
        <Link href={href} className="pc-more">{t("view_detail")}</Link>
      </div>
      <div className="pc-tabs" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div>
    </article>
  );
}
