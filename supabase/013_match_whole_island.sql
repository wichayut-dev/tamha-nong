-- 013: ขยายการจับคู่ให้ครอบคลุมทั้งเกาะ
-- เหตุผล: คนที่เจอน้องมักอุ้มกลับบ้านก่อนแล้วค่อยลงประกาศจากบ้านตัวเอง
--         หมุดของประกาศ "เจอน้อง" จึงอาจอยู่คนละมุมเกาะกับจุดที่น้องหายจริง
-- เกณฑ์ใหม่: ใกล้กัน (<=12 กม.) หรืออยู่พื้นที่เดียวกัน = จับคู่เหมือนเดิม
--            ไกลกว่านั้นจับคู่ได้ถ้าสีขนตรงกันและเวลาห่างกันไม่เกิน 21 วัน
-- ต้องรัน 012_match_alerts.sql มาก่อน / รันซ้ำได้ ไม่มีรหัสลับในไฟล์นี้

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
     and (c.area = p.area or c.km <= 12                  -- ใกล้กัน
          or (c.fur = p.fur and c.days <= 21))           -- ไกลแต่สีขนและเวลาตรงกัน
   order by score desc
   limit 20;
$$;

notify pgrst, 'reload schema';
