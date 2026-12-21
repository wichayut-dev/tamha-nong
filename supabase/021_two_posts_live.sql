-- 021: เครื่องใหม่ลงได้ 2 ประกาศใน 24 ชม. ขึ้นเว็บทันที (เดิมได้ 1) ประกาศที่ 3 ขึ้นไปรอผู้ดูแล
-- ยังคงกัน: รูปไม่ผ่าน / มีลิงก์หรือคำต้องห้าม = รอผู้ดูแล, จำกัด 5 ประกาศต่อชั่วโมง, ถูกรายงาน 2 IP ซ่อนอัตโนมัติ
-- ต้องรัน 018-020 ก่อน  /  รันซ้ำได้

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
  v_ip text := private.ip_hash();
  v_trusted boolean := public.is_admin() or exists (select 1 from private.trusted_ips t where t.ip_hash = v_ip);
  -- นับประกาศจากเครื่องนี้ใน 24 ชม. ที่ผ่านมา: 2 ประกาศแรกขึ้นทันที ประกาศที่ 3 ขึ้นไปรอผู้ดูแล
  v_recent boolean := (select count(*) from private.post_meta m join posts p on p.id = m.post_id
                       where m.ip_hash = v_ip and p.created_at > now() - interval '24 hours') >= 2;
  v_bad boolean := private.bad_text(concat_ws(' ', p_name, p_description, p_contact_name, p_reward, p_species_other, p_line_id));
  v_hidden boolean;
begin
  if p_status not in ('lost','found') then raise exception 'status must be lost or found'; end if;
  if p_fur is null or trim(p_fur) = '' then raise exception 'fur_required'; end if;
  if p_area is null or trim(p_area) = '' then raise exception 'area_required'; end if;
  if p_status = 'lost' and (p_photo_url is null or trim(p_photo_url) = '') then raise exception 'photo_required'; end if;
  if p_breed is not null and p_breed !~ '^[a-z]{2,20}$' then raise exception 'breed_invalid'; end if;
  if v_check not in ('ok','warn','block','unknown','none') then v_check := 'unknown'; end if;
  if p_photo_url is null then v_check := 'none'; end if;

  v_hidden := v_bad
           or (p_photo_url is not null and v_check <> 'ok')
           or (not v_trusted and v_recent);

  insert into posts (status, species, species_other, name, fur, area, lat, lng, description, phone, reward,
                     photo_url, contact_name, line_id, happened_at, place_photo_url, photo_check, hidden, pending, breed)
  values (p_status, p_species, case when p_species = 'other' then nullif(trim(p_species_other),'') end,
          nullif(trim(p_name),''), p_fur, p_area, p_lat, p_lng,
          trim(p_description), trim(p_phone), nullif(trim(p_reward),''), p_photo_url,
          nullif(trim(p_contact_name),''), nullif(trim(p_line_id),''),
          least(coalesce(p_happened_at, now()), now()), p_place_photo_url, v_check, v_hidden, v_hidden, nullif(trim(p_breed),''))
  returning posts.id into v_id;
  insert into post_secrets (post_id, token_hash) values (v_id, crypt(v_token, gen_salt('bf')));
  insert into private.post_meta (post_id, ip_hash) values (v_id, v_ip) on conflict do nothing;
  return query select v_id, v_token, v_hidden;
end $$;
revoke all on function public.create_post(text,text,text,text,text,double precision,double precision,text,text,text,text,text,text,text,timestamptz,text,text,text) from public;
grant execute on function public.create_post(text,text,text,text,text,double precision,double precision,text,text,text,text,text,text,text,timestamptz,text,text,text) to anon, authenticated;

