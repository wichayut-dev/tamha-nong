-- 020: ประกาศแรกจากเครื่องใหม่ขึ้นทันทีถ้ารูปผ่าน แต่ยังกันคนป่วนด้วยหลายชั้น
-- ต้องรัน 018 และ 019 ก่อน  /  รันซ้ำได้
--
-- เครื่องใหม่ (ยังไม่เคยได้รับอนุมัติ):
--   - ประกาศแรกใน 24 ชม. ขึ้นทันที ถ้ารูปผ่านการตรวจ และไม่มีลิงก์/คำต้องห้าม
--   - ประกาศที่ 2 ขึ้นไปใน 24 ชม. รอผู้ดูแล (คนป่วนมักโพสต์รัว)
--   - ผู้ดูแลได้แจ้งเตือนทุกครั้งที่มีประกาศจากเครื่องใหม่ขึ้นเว็บ กดซ่อนได้ทันที
--   - ถูกรายงานจาก 2 IP ก็ซ่อนอัตโนมัติ (ประกาศที่ผู้ดูแลอนุมัติแล้วไม่โดน)
-- ทุกเครื่อง: ข้อความที่มีลิงก์ คำหยาบ หรือคำโฆษณาพนัน รอผู้ดูแลเสมอ

create or replace function private.bad_text(p text) returns boolean language sql immutable as $$
  select coalesce(p, '') ~* '(https?://|www\.|\.com\b|\.net\b|\.xyz\b|bit\.ly|t\.me/|สล็อต|บาคาร่า|คาสิโน|แทงบอล|เว็บตรง|เครดิตฟรี|slot|casino|porn|xxx|เย็ด|ควย|หี|เหี้ย|สัส|fuck)' $$;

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
  v_recent boolean := exists (select 1 from private.post_meta m join posts p on p.id = m.post_id
                              where m.ip_hash = v_ip and p.created_at > now() - interval '24 hours');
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

-- แจ้งผู้ดูแล: รอตรวจ / ขึ้นแล้วจากเครื่องใหม่ (กดเข้าไปซ่อนได้) / ประกาศปกติ
create or replace function private.push_on_post() returns trigger
language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v_url text := '/p/' || new.id::text;
  v_admins jsonb := (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth))
                       from admin_push_subscriptions);
  v_new boolean := not public.is_admin() and not exists (select 1 from private.trusted_ips t where t.ip_hash = private.ip_hash());
begin
  if new.hidden then
    perform private.send_push(v_admins,
      '🟡 รอตรวจ: ' || private.pet_th(new) || ' · ' || private.area_th(new.area),
      private.push_body(new) || E'\nแตะเพื่อดูแล้วกดแสดงหรือลบ', '/admin');
    return new;
  end if;
  perform private.send_push(v_admins,
    case when v_new then '🆕 ขึ้นแล้ว (เครื่องใหม่) · ' else 'ประกาศใหม่ · ' end || private.push_title(new),
    private.push_body(new) || case when v_new then E'\nถ้าเป็นโพสต์ป่วน แตะแล้วกดซ่อนที่ /admin' else '' end,
    case when v_new then '/admin' else v_url end);
  perform private.push_on_post_body(new);
  return new;
exception when others then
  return new;
end $$;

-- รายงาน: ประกาศที่ยังไม่ผ่านผู้ดูแล ซ่อนเมื่อถูกแจ้งจาก 2 IP / ที่อนุมัติแล้วไม่ซ่อนอัตโนมัติ
create or replace function private.after_report() returns trigger
language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v_people int;
  v_post public.posts;
  v_hidden boolean := false;
begin
  select count(distinct ip_hash) into v_people from reports
   where post_id = new.post_id and created_at > now() - interval '7 days';
  select * into v_post from posts where id = new.post_id;
  if v_people >= 2 and not v_post.hidden and not v_post.approved then
    update posts set hidden = true, pending = true where id = new.post_id;
    v_hidden := true;
  end if;
  perform private.send_push(
    (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)) from admin_push_subscriptions),
    case when v_hidden then '⚠️ ซ่อนประกาศอัตโนมัติ (ถูกแจ้ง ' || v_people || ' คน)'
         else '⚠️ มีคนแจ้งโพสต์ไม่เหมาะสม (' || v_people || ' คน)' end,
    private.pet_th(v_post) || ': ' || left(new.reason, 100), '/admin');
  return new;
end $$;

-- แจ้งเห็นน้อง: ข้อความที่มีลิงก์/คำต้องห้ามรอตรวจ (นอกนั้นเหมือน 019)
create or replace function private.before_sighting() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  perform private.hit('sighting', 8, 600, interval '1 hour');
  if session_user = 'authenticator' then
    new.created_at := now();
    if public.is_admin() then
      new.hidden := false;
    elsif private.bad_text(new.note) then
      new.hidden := true;
    elsif new.photo_url is null then
      new.photo_check := null;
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
