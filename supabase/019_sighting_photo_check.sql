-- 019: ตรวจรูปตอนแจ้ง "เห็นน้อง" แบบเดียวกับตอนลงประกาศ
-- ต้องรัน 018 ก่อน (ใช้ trusted_ips / ip_hash)
-- รูปขึ้นทันทีเฉพาะเมื่อ: ระบบตรวจรูปบอกว่าเห็นน้องชัด (ok) และเครื่องนี้เคยได้รับอนุมัติแล้ว
-- นอกนั้นซ่อนไว้รอผู้ดูแลกด "แสดง" ที่ /admin
-- รันซ้ำได้

alter table public.sightings add column if not exists photo_check text;
alter table public.sightings drop constraint if exists sightings_photo_check_valid;
alter table public.sightings add constraint sightings_photo_check_valid
  check (photo_check is null or photo_check in ('ok','warn','blocked','block','unknown')) not valid;
grant insert (photo_check) on public.sightings to anon, authenticated;

create or replace function private.before_sighting() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  perform private.hit('sighting', 8, 600, interval '1 hour');
  if session_user = 'authenticator' then
    new.created_at := now();
    if new.photo_url is null then
      new.photo_check := null;
      new.hidden := false;
    elsif public.is_admin() then
      new.hidden := false;
    else
      new.hidden := coalesce(new.photo_check, 'unknown') <> 'ok'
        or not exists (select 1 from private.trusted_ips t where t.ip_hash = private.ip_hash());
    end if;
  end if;
  new.seen_at := least(greatest(coalesce(new.seen_at, now()), now() - interval '30 days'), now());
  if not exists (select 1 from posts p where p.id = new.post_id and p.hidden = false) then
    raise exception 'post not found';
  end if;
  return new;
end $$;

notify pgrst, 'reload schema';
