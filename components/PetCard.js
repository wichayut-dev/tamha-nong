import Link from "next/link";
import Tr from "./Tr";
import { PetPhoto } from "./PetAvatar";
import { STATUS, thumbPhoto, areaName, eventAt, eventVerb, isSample, petTitle, lineUrl, rewardText, postBreed, furName } from "@/lib/data";
import TimeAgo from "./TimeAgo";
import { t } from "@/lib/i18n";

// การ์ดประกาศแบบใบปลิว: ป้าย หาย/เจอ รูป ชื่อ สายพันธุ์ พื้นที่ ค่าตอบแทน แล้วแถบเบอร์โทรฉีกได้ด้านล่าง
export default function PetCard({ post }) {
  const seen = post.sightings?.[0]?.count ?? 0;
  const href = `/p/${post.id}`;
  const src = thumbPhoto(post);
  const line = lineUrl(post.line_id);
  const kind = [postBreed(post), furName(post.fur)].filter(Boolean).join(" · ");
  return (
    <article className={`pcard ${post.status}`}>
      <span className="pc-pin" aria-hidden="true" />
      <div className="pc-band" aria-hidden="true"><span>{STATUS[post.status]}</span></div>
      <Link href={href} className="pc-photo" tabIndex={-1} aria-hidden="true">
        {src && <span className="pc-blur" style={{ backgroundImage: `url("${src}")` }} />}
        <PetPhoto post={post} size={96} thumb />
        <span className="pc-status">{STATUS[post.status]}</span>
        {isSample(post) && <span className="pc-sample">{t("sample")}</span>}
      </Link>
      <div className="pc-body">
        <h3><Link href={href}><Tr>{petTitle(post)}</Tr></Link></h3>
        <div className="pc-pills">
          {Number.isFinite(post._km) && <span className="pill-km">{t("km_away", { d: post._km < 10 ? post._km.toFixed(1) : Math.round(post._km) })}</span>}
          {eventVerb(post) && <span className="pill-time">{eventVerb(post)} <TimeAgo iso={eventAt(post)} /></span>}
          {seen > 0 && post.status !== "home" && <span className="pill-seen">{t("card_seen", { n: seen })}</span>}
        </div>
        {kind && <div className="pc-meta pc-kind"><span><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="10" r="2.1" /><circle cx="10" cy="5.8" r="2.1" /><circle cx="14" cy="5.8" r="2.1" /><circle cx="18" cy="10" r="2.1" /><path d="M12 11c-3 0-6 4-6 6.5C6 19 7 20 8.5 20c1.3 0 2.2-.8 3.5-.8s2.2.8 3.5.8c1.5 0 2.5-1 2.5-2.5C18 15 15 11 12 11Z" /></svg><Tr>{kind}</Tr></span></div>}
        <div className="pc-meta">
          <span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z" /><circle cx="12" cy="10" r="2.2" /></svg>
            {areaName(post.area)}
          </span>
        </div>
        {post.reward && post.status === "lost" && <div className="pc-reward">{t("card_reward", { r: "" }).trim()} <Tr>{rewardText(post.reward)}</Tr></div>}
      </div>
      <div className="pc-foot">
        <a className="pc-phone" href={`tel:${post.phone}`}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1Z" /></svg>
          {post.phone}
        </a>
        {line && (
          <a className="pc-line" href={line} target="_blank" rel="noopener noreferrer" aria-label={`LINE ${post.line_id}`}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3C6.5 3 2 6.6 2 11c0 3.9 3.5 7.2 8.3 7.9.3.1.8.2.9.5.1.3.1.7 0 1l-.1.9c0 .3-.2 1 .9.5 1.1-.5 6-3.5 8.2-6.1C21.6 14.3 22 12.7 22 11c0-4.4-4.5-8-10-8Zm-3.6 10.3H6.4a.5.5 0 0 1-.5-.5V8.7a.5.5 0 0 1 1 0v3.6h1.5a.5.5 0 0 1 0 1Zm1.6-.5a.5.5 0 0 1-1 0V8.7a.5.5 0 0 1 1 0Zm4.6 0a.5.5 0 0 1-.9.3l-2-2.8v2.5a.5.5 0 0 1-1 0V8.7a.5.5 0 0 1 .9-.3l2 2.8V8.7a.5.5 0 0 1 1 0Zm3.3-2.6a.5.5 0 0 1 0 1h-1.5v1h1.5a.5.5 0 0 1 0 1h-2a.5.5 0 0 1-.5-.5V8.7c0-.3.2-.5.5-.5h2a.5.5 0 0 1 0 1h-1.5v1Z"/></svg>
            LINE
          </a>
        )}
        <Link href={href} className="pc-more">{t("view_detail")}</Link>
      </div>
      <div className="pc-tabs" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i}><span>{post.phone}</span></i>)}</div>
    </article>
  );
}
