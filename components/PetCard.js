import Link from "next/link";
import Tr from "./Tr";
import { PetPhoto } from "./PetAvatar";
import { STATUS, safePhoto, areaName, eventAt, eventVerb, isSample, petTitle } from "@/lib/data";
import TimeAgo from "./TimeAgo";
import { t } from "@/lib/i18n";

// การ์ดประกาศ: รูปเต็มความกว้างด้านบน ป้ายสถานะ ชื่อ พื้นที่ เวลา แล้วเบอร์โทรกับปุ่มดูรายละเอียด
export default function PetCard({ post }) {
  const seen = post.sightings?.[0]?.count ?? 0;
  const href = `/p/${post.id}`;
  const src = safePhoto(post.photo_url);
  return (
    <article className={`pcard ${post.status}`}>
      <Link href={href} className="pc-photo" tabIndex={-1} aria-hidden="true">
        {src && <span className="pc-blur" style={{ backgroundImage: `url("${src}")` }} />}
        <PetPhoto post={post} size={96} />
        <span className="pc-status">{STATUS[post.status]}</span>
        {isSample(post) && <span className="pc-sample">{t("sample")}</span>}
        {seen > 0 && post.status !== "home" && <span className="pc-seen">{t("card_seen", { n: seen })}</span>}
      </Link>
      <div className="pc-body">
        <h3><Link href={href}><Tr>{petTitle(post)}</Tr></Link></h3>
        <div className="pc-meta">
          <span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z" /><circle cx="12" cy="10" r="2.2" /></svg>
            {areaName(post.area)}
          </span>
          {eventVerb(post) && (
            <span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></svg>
              {eventVerb(post)} <TimeAgo iso={eventAt(post)} />
            </span>
          )}
        </div>
        {post.reward && post.status === "lost" && <div className="pc-reward">{t("card_reward", { r: "" }).trim()} <Tr>{post.reward}</Tr></div>}
      </div>
      <div className="pc-foot">
        <a className="pc-phone" href={`tel:${post.phone}`}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1Z" /></svg>
          {post.phone}
        </a>
        <Link href={href} className="pc-more">{t("view_detail")}</Link>
      </div>
    </article>
  );
}
