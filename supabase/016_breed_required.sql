-- 016: สายพันธุ์ (ไม่บังคับ) + ช่องบังคับฝั่งฐานข้อมูล
-- - เพิ่มคอลัมน์ posts.breed
-- - create_post รับ p_breed เพิ่ม และปฏิเสธประกาศที่ไม่มีสี/พื้นที่ หรือประกาศน้องหายที่ไม่มีรูป
-- - ลบ create_post ฉบับก่อน (17 ช่อง) เหลือฉบับเดียว
-- รันซ้ำได้ / ไม่มีรหัสลับในไฟล์นี้ / ต้องรัน 014 และ 015 มาก่อน

alter table public.posts add column if not exists breed text;
alter table public.posts drop constraint if exists posts_breed_valid;
alter table public.posts add constraint posts_breed_valid check (breed is null or breed ~ '^[a-z]{2,20}$') not valid;

drop function if exists public.create_post(text,text,text,text,text,double precision,double precision,text,text,text,text,text,text,text,timestamptz,text,text);
create or replace function public.create_post(
  p_status text, p_species text, p_name text, p_fur text, p_area text,
  p_lat double precision, p_lng double precision, p_description text,
  p_phone text, p_reward text, p_photo_url text,
  p_contact_name text, p_line_id text, p_species_other text, p_happened_at timestamptz,
  p_place_photo_url text, p_photo_check text default null, p_breed text default null
) returns table (id uuid, edit_token text, pending boolean)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid;
  v_token text := encode(gen_random_bytes(16), 'hex');
  v_check text := coalesce(nullif(trim(p_photo_check), ''), 'unknown');
  v_hidden boolean;
begin
  if p_status not in ('lost','found') then
    raise exception 'status must be lost or found';
  end if;
  -- ช่องบังคับ: กันคนยิงตรงข้ามหน้าเว็บ
  if p_fur is null or trim(p_fur) = '' then raise exception 'fur_required'; end if;
  if p_area is null or trim(p_area) = '' then raise exception 'area_required'; end if;
  if p_status = 'lost' and (p_photo_url is null or trim(p_photo_url) = '') then raise exception 'photo_required'; end if;
  if p_breed is not null and p_breed !~ '^[a-z]{2,20}$' then raise exception 'breed_invalid'; end if;
  if v_check not in ('ok','warn','block','unknown','none') then
    v_check := 'unknown';
  end if;
  -- ไม่มีรูป = ไม่ต้องตรวจ / มีรูปแต่ผลตรวจไม่ใช่ ok = ซ่อนไว้รอผู้ดูแล
  if p_photo_url is null then
    v_check := 'none';
    v_hidden := false;
  else
    v_hidden := v_check <> 'ok';
  end if;

  insert into posts (status, species, species_other, name, fur, area, lat, lng, description, phone, reward,
                     photo_url, contact_name, line_id, happened_at, place_photo_url, photo_check, hidden, breed)
  values (p_status, p_species, case when p_species = 'other' then nullif(trim(p_species_other),'') end,
          nullif(trim(p_name),''), p_fur, p_area, p_lat, p_lng,
          trim(p_description), trim(p_phone), nullif(trim(p_reward),''), p_photo_url,
          nullif(trim(p_contact_name),''), nullif(trim(p_line_id),''),
          least(coalesce(p_happened_at, now()), now()), p_place_photo_url, v_check, v_hidden, nullif(trim(p_breed),''))
  returning posts.id into v_id;
  insert into post_secrets (post_id, token_hash) values (v_id, crypt(v_token, gen_salt('bf')));
  return query select v_id, v_token, v_hidden;
end $$;
revoke all on function public.create_post(text,text,text,text,text,double precision,double precision,text,text,text,text,text,text,text,timestamptz,text,text,text) from public;
grant execute on function public.create_post(text,text,text,text,text,double precision,double precision,text,text,text,text,text,text,text,timestamptz,text,text,text) to anon, authenticated;

notify pgrst, 'reload schema';
