-- 012: แจ้งเตือนตอนมีคนเจอน้อง + จับคู่ประกาศหาย/เจอ แล้วแจ้งเจ้าของอีกฝั่ง
-- ต้องรัน 010_push.sql และ 011_moderation_alerts.sql มาก่อน
-- รันทั้งไฟล์ใน Supabase > SQL Editor (รันซ้ำได้ ไม่เสียหาย)
-- ไฟล์นี้ไม่มีรหัสลับ ใช้ private.send_push ที่ตั้งไว้แล้วใน 011

-- ---------- ระยะทางเป็นกิโลเมตร (สูตร haversine ไม่ต้องลงส่วนเสริมเพิ่ม) ----------
create or replace function private.km(lat1 double precision, lng1 double precision,
                                      lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

-- ---------- ประกาศฝั่งตรงข้ามที่น่าจะเป็นน้องตัวเดียวกัน ----------
-- เกณฑ์เดียวกับฝั่งเว็บ (lib/match.js): ชนิดเดียวกัน, ห่างไม่เกิน 12 กม. หรืออยู่พื้นที่เดียวกัน,
-- เวลาห่างกันไม่เกิน 45 วัน, คะแนนรวมตั้งแต่ 3 ขึ้นไป
create or replace function private.matches_of(p public.posts)
returns table (id uuid, score int)
language sql stable set search_path = public, private as $$
  with c as (
    select o.id, o.area, o.fur,
           private.km(p.lat, p.lng, o.lat, o.lng) as km,
           abs(extract(epoch from coalesce(o.happened_at, o.created_at)
                              - coalesce(p.happened_at, p.created_at))) / 86400 as days
      from public.posts o
     where o.id <> p.id
       and o.hidden = false
       and o.species = p.species
       and o.status = case p.status when 'lost' then 'found' when 'found' then 'lost' end
       -- สัตว์ชนิดอื่น: ถ้าทั้งคู่ระบุชนิดไว้และไม่ตรงกัน (กระต่าย vs นก) ไม่นับ
       and (p.species <> 'other'
            or btrim(coalesce(p.species_other, '')) = ''
            or btrim(coalesce(o.species_other, '')) = ''
            or lower(btrim(p.species_other)) = lower(btrim(o.species_other)))
       and o.created_at > now() - interval '75 days'
  )
  select c.id,
         ((case when c.area = p.area then 3 else 0 end)
        + (case when c.km <= 2 then 3 when c.km <= 5 then 2 when c.km <= 12 then 1 else 0 end)
        + (case when c.fur = p.fur then 2 else 0 end)
        + (case when c.days <= 7 then 2 when c.days <= 21 then 1 else 0 end))::int as score
    from c
   where c.days <= 45
     and (c.area = p.area or c.km <= 12)
   order by score desc
   limit 20;
$$;

-- ---------- มีประกาศใหม่ -> แจ้งแอดมิน + คนในพื้นที่ + เจ้าของประกาศที่จับคู่ได้ ----------
create or replace function private.push_on_post() returns trigger
language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v_url text := '/p/' || new.id::text;
  v_subs jsonb;
begin
  if new.hidden then return new; end if;

  -- 1) แจ้งแอดมินทุกประกาศ
  perform private.send_push(
    (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth))
       from admin_push_subscriptions),
    'ประกาศใหม่: ' || case new.status when 'found' then 'พบ' else 'หาย' end || ' ' || private.pet_th(new),
    private.area_th(new.area) || ' ' || left(coalesce(new.description, ''), 80),
    v_url);

  -- 2) แจ้งคนที่สมัครรับข่าวพื้นที่นั้น ทั้งน้องหายและเจอน้อง
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth))
    into v_subs
    from (select endpoint, p256dh, auth from area_subscriptions
           where area = new.area order by created_at desc limit 500) s;
  if new.status = 'lost' then
    perform private.send_push(v_subs,
      private.pet_th(new) || 'หายแถว' || private.area_th(new.area),
      coalesce(nullif(left(trim(new.description), 100), ''), 'แตะเพื่อดูรูปและจุดที่หาย ถ้าเห็นช่วยแจ้งเจ้าของด้วย'),
      v_url);
  elsif new.status = 'found' then
    perform private.send_push(v_subs,
      'มีคนเจอ' || private.pet_th(new) || 'แถว' || private.area_th(new.area),
      coalesce(nullif(left(trim(new.description), 100), ''), 'แตะดูรูป เผื่อเป็นน้องของคนที่คุณรู้จัก'),
      v_url);
  end if;

  -- 3) แจ้งเจ้าของประกาศฝั่งตรงข้ามที่น่าจะเป็นน้องตัวเดียวกัน
  select jsonb_agg(distinct jsonb_build_object('endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth))
    into v_subs
    from private.matches_of(new) m
    join public.push_subscriptions ps on ps.post_id = m.id;
  perform private.send_push(v_subs,
    case new.status when 'found' then 'มีคนเจอ' || private.pet_th(new) || ' อาจเป็นน้องของคุณ'
                    else 'มีคนตามหา' || private.pet_th(new) || ' อาจเป็นตัวที่คุณเจอ' end,
    private.area_th(new.area) || ' แตะดูรูปว่าใช่น้องตัวเดียวกันไหม',
    v_url);

  return new;
exception when others then
  return new;   -- แจ้งเตือนพลาดก็ไม่ให้กระทบการลงประกาศ
end $$;

drop trigger if exists posts_push on public.posts;
create trigger posts_push after insert on public.posts
  for each row execute function private.push_on_post();

notify pgrst, 'reload schema';
