-- 024: ลบประกาศแล้วลบไฟล์รูปด้วย + ให้แอดมินเคลียร์รูปค้างได้
-- วิธีใช้: Supabase → SQL Editor → วางทั้งไฟล์ → Run (รันซ้ำได้) ไฟล์นี้ยังไม่ลบรูปใด ๆ การลบเกิดตอนแอดมินกดในหน้า /admin

-- ตัดนามสกุลและ -t ออก เพื่อให้รูปเต็มกับรูปย่อนับเป็นรูปเดียวกัน
create or replace function private.photo_base(p text) returns text
language sql immutable as $$
  select regexp_replace(regexp_replace(p, '^.*/pet-photos/', ''), '(-t)?\.(jpg|png|webp)$', '') $$;
revoke all on function private.photo_base(text) from public;

-- รายชื่อไฟล์ที่ไม่มีประกาศไหนใช้แล้ว (เฉพาะแอดมิน)
--   ไม่ส่งอะไรมา = ไฟล์ค้างทั้งหมดที่เก่ากว่า 1 ชม. (รูปที่คนกำลังลงประกาศอยู่จะไม่โดน)
--   ส่งลิงก์รูปมา = ดูเฉพาะรูปเหล่านั้น ใช้ตอนเพิ่งลบประกาศ
create or replace function public.admin_unused_photos(p_urls text[] default null) returns table (name text)
language sql stable security definer set search_path = public, private as $$
  with used as (
    select private.photo_base(u) as base from (
      select photo_url as u from posts union all select place_photo_url from posts
      union all select photo_url from sightings union all select url from private.held_photos
    ) x where u is not null
  )
  select o.name from storage.objects o
   where public.is_admin()
     and o.bucket_id = 'pet-photos'
     and o.name ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}/[A-Za-z0-9-]{8,60}\.(jpg|png|webp)$'
     and not exists (select 1 from used where used.base = private.photo_base(o.name))
     and case when p_urls is null then o.created_at < now() - interval '1 hour'
              else private.photo_base(o.name) in (select private.photo_base(u) from unnest(p_urls) u) end
   order by o.created_at
   limit 1000 $$;
revoke all on function public.admin_unused_photos(text[]) from public, anon;
grant execute on function public.admin_unused_photos(text[]) to authenticated;

-- Storage ต้องให้แอดมิน "เห็น" ไฟล์ก่อนถึงจะลบได้ คนทั่วไปยังไล่ดูรายชื่อไฟล์ไม่ได้เหมือนเดิม
drop policy if exists "pet photos admin read" on storage.objects;
create policy "pet photos admin read" on storage.objects
  for select to authenticated using (bucket_id = 'pet-photos' and public.is_admin());
drop policy if exists "pet photos admin delete" on storage.objects;
create policy "pet photos admin delete" on storage.objects
  for delete to authenticated using (bucket_id = 'pet-photos' and public.is_admin());

-- ตรวจผล: ควรได้จำนวนไฟล์รูปทั้งหมดที่เก็บอยู่ตอนนี้
select count(*) as "ไฟล์รูปทั้งหมด" from storage.objects where bucket_id = 'pet-photos';
