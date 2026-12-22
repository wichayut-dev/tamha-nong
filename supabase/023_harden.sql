-- 023: ปิดช่องโหว่รอบที่ 3  /  ต้องรัน 018-022 ก่อน  /  รันซ้ำได้  /  ไม่มีรหัสลับ
--  1) รูปต้องมาจากที่เก็บรูปของโปรเจกต์นี้เท่านั้น (เดิมรับ Supabase ของใครก็ได้ เจ้าของสลับรูปทีหลังได้)
--  2) ชื่อไฟล์รูปที่มีประกาศใช้แล้ว อัปโหลดเพิ่มหรือแทรกรูปย่อทีหลังไม่ได้
--  3) IPv6 นับเป็นวง /64 (เดิมมือถือเครื่องเดียวเปลี่ยน IP ได้ไม่จำกัด จำนวนที่จำกัดไว้จึงไม่มีผล)
--  4) ลบประกาศแล้วลงใหม่ ไม่รีเซ็ตโควตา 2 ประกาศต่อวัน
--  5) รูปสถานที่จากเครื่องใหม่ รอผู้ดูแลก่อน (รูปนี้ไม่ผ่านระบบตรวจรูป) ตัวประกาศยังขึ้นทันที
--  6) สมัครแจ้งเตือนปลอมเบียดคนจริงไม่ได้ / แจ้งซ้ำ แจ้งเห็นรัว ๆ ไม่ได้
--  7) เครื่องที่เชื่อถือหมดอายุใน 7 วัน / จำกัดรูปต่อวัน / ปิดสิทธิ์เรียกฟังก์ชันภายใน
-- ถ้านำโค้ดไปใช้กับ Supabase อื่น: เปลี่ยน eoezgwsoauilcgtxytjw ใน private.photo_ok

-- ---------- 1) ที่มาของรูป ----------
create or replace function private.photo_ok(p_url text) returns boolean language sql immutable as $$
  select p_url is null
      or p_url ~ '^https://eoezgwsoauilcgtxytjw\.supabase\.co/storage/v1/object/public/pet-photos/[0-9]{4}-[0-9]{2}-[0-9]{2}/[A-Za-z0-9-]{8,60}\.(jpg|png|webp)$'
      or p_url ~ '^/samples/[a-z0-9-]{1,40}\.jpg$' $$;

create or replace function private.check_photos() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.photo_ok(new.photo_url) then raise exception 'photo_url_safe'; end if;
  if tg_table_name = 'posts' then
    if not private.photo_ok(new.place_photo_url) then raise exception 'photo_url_safe'; end if;
  end if;
  return new;
end $$;
drop trigger if exists posts_photos on public.posts;
create trigger posts_photos before insert or update of photo_url, place_photo_url on public.posts
  for each row execute function private.check_photos();
drop trigger if exists sightings_photos on public.sightings;
create trigger sightings_photos before insert or update of photo_url on public.sightings
  for each row execute function private.check_photos();

-- ---------- 3) IP: IPv6 ใช้วง /64 ----------
create or replace function private.req_ip() returns text
language plpgsql stable as $$
declare h json; v text; i inet;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then h := null;
  end;
  v := trim(coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)));
  v := regexp_replace(v, '^::ffff:(\d+\.\d+\.\d+\.\d+)$', '\1', 'i');
  begin
    i := v::inet;
    if family(i) = 6 then v := network(set_masklen(i, 64))::text; end if;
  exception when others then null;
  end;
  return coalesce(nullif(v, ''), 'unknown');
end $$;

-- ---------- 5) รูปสถานที่ที่รอตรวจ (อ่านได้เฉพาะผู้ดูแล) ----------
create table if not exists private.held_photos (
  post_id uuid primary key references public.posts(id) on delete cascade,
  url text not null
);
create or replace function public.admin_held_photos() returns table (post_id uuid, url text)
language sql stable security definer set search_path = public, private as $$
  select h.post_id, h.url from private.held_photos h where public.is_admin() $$;
create or replace function public.admin_review_place(p_id uuid, p_ok boolean) returns boolean
language plpgsql security definer set search_path = public, private as $$
begin
  if not coalesce(public.is_admin(), false) then return false; end if;
  if p_ok then
    update posts set place_photo_url = h.url from private.held_photos h where h.post_id = p_id and posts.id = p_id;
  end if;
  delete from private.held_photos h where h.post_id = p_id;
  return true;
end $$;
revoke all on function public.admin_held_photos() from public, anon;
revoke all on function public.admin_review_place(uuid, boolean) from public, anon;
grant execute on function public.admin_held_photos() to authenticated;
grant execute on function public.admin_review_place(uuid, boolean) to authenticated;

-- ---------- 4 + 5) ลงประกาศ ----------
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
  -- 2 ประกาศแรกใน 24 ชม. ขึ้นทันที ประกาศที่ 3 รอผู้ดูแล
  -- นับจากประวัติการลง (ไม่ใช่ประกาศที่ยังอยู่) การลบแล้วลงใหม่จึงไม่รีเซ็ตจำนวน
  v_recent boolean := (select count(*) from private.rate_events e
                       where e.action = 'post' and e.ip = private.req_ip() and e.at > now() - interval '24 hours') >= 2;
  v_hold_place boolean := p_place_photo_url is not null and not v_trusted;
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
  if not private.photo_ok(p_place_photo_url) then raise exception 'posts_place_photo_url_safe'; end if;

  v_hidden := v_bad
           or (p_photo_url is not null and v_check <> 'ok')
           or (not v_trusted and v_recent);

  insert into posts (status, species, species_other, name, fur, area, lat, lng, description, phone, reward,
                     photo_url, contact_name, line_id, happened_at, place_photo_url, photo_check, hidden, pending, breed)
  values (p_status, p_species, case when p_species = 'other' then nullif(trim(p_species_other),'') end,
          nullif(trim(p_name),''), p_fur, p_area, p_lat, p_lng,
          trim(p_description), trim(p_phone), nullif(trim(p_reward),''), p_photo_url,
          nullif(trim(p_contact_name),''), nullif(trim(p_line_id),''),
          least(coalesce(p_happened_at, now()), now()), case when v_hold_place then null else p_place_photo_url end, v_check, v_hidden, v_hidden, nullif(trim(p_breed),''))
  returning posts.id into v_id;
  insert into post_secrets (post_id, token_hash) values (v_id, crypt(v_token, gen_salt('bf')));
  insert into private.post_meta (post_id, ip_hash) values (v_id, v_ip) on conflict do nothing;
  if v_hold_place then
    insert into private.held_photos (post_id, url) values (v_id, p_place_photo_url);
  end if;
  return query select v_id, v_token, v_hidden;
end $$;
revoke all on function public.create_post(text,text,text,text,text,double precision,double precision,text,text,text,text,text,text,text,timestamptz,text,text,text) from public;
grant execute on function public.create_post(text,text,text,text,text,double precision,double precision,text,text,text,text,text,text,text,timestamptz,text,text,text) to anon, authenticated;


-- ---------- 2) อัปโหลดรูป ----------
create or replace function private.allow_upload(p_name text) returns boolean
language plpgsql security definer set search_path = public, private as $$
declare v_base text := regexp_replace(p_name, '(-t)?\.(jpg|png|webp)$', '');
begin
  -- รูปถูกใช้ในประกาศแล้ว = ปิดชื่อนั้น กันสลับหรือแทรกรูปย่อหลังผ่านการตรวจ
  if exists (select 1 from posts p where strpos(p.photo_url, '/pet-photos/' || v_base) > 0
                                      or strpos(p.place_photo_url, '/pet-photos/' || v_base) > 0)
     or exists (select 1 from private.held_photos h where strpos(h.url, '/pet-photos/' || v_base) > 0)
     or exists (select 1 from sightings s where strpos(s.photo_url, '/pet-photos/' || v_base) > 0) then
    return false;
  end if;
  perform private.hit('upload', 15, 600, interval '1 hour');
  return private.hit('upload_day', 40, 3000, interval '24 hours');
end $$;
drop policy if exists "pet photos upload" on storage.objects;
create policy "pet photos upload" on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'pet-photos'
    and name ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}/[A-Za-z0-9-]{8,60}\.(jpg|png|webp)$'
    and private.allow_upload(name)
  );
drop function if exists private.allow_upload();

-- ---------- 6) แจ้งเห็น / รายงาน / สมัครแจ้งเตือน ----------
create or replace function private.before_sighting() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  perform private.hit('sighting', 8, 600, interval '1 hour');
  -- เครื่องเดียวแจ้งประกาศเดิมได้ 3 ครั้งต่อชั่วโมง (กันก่อกวนเจ้าของคนเดียว)
  perform private.hit('sight:' || new.post_id::text, 3, 200, interval '1 hour');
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


-- เครื่องเดียวรายงานโพสต์เดิมซ้ำใน 7 วัน ไม่นับและไม่บันทึก
create or replace function private.before_report() returns trigger
language plpgsql security definer set search_path = public, private, extensions as $$
begin
  perform private.hit('report', 10, 300, interval '1 hour');
  if session_user = 'authenticator' then new.created_at := now(); end if;
  new.ip_hash := private.ip_hash();
  if exists (select 1 from reports r where r.post_id = new.post_id and r.ip_hash = new.ip_hash
             and r.created_at > now() - interval '7 days') then return null; end if;
  return new;
end $$;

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
  -- โพสต์เดิมถูกแจ้งซ้ำใน 10 นาที ไม่ต้องเด้งหาผู้ดูแลทุกครั้ง
  if not v_hidden and exists (select 1 from reports r where r.post_id = new.post_id and r.id <> new.id
                              and r.created_at > now() - interval '10 minutes') then return new; end if;
  perform private.send_push(
    (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)) from admin_push_subscriptions),
    case when v_hidden then '⚠️ ซ่อนประกาศอัตโนมัติ (ถูกแจ้ง ' || v_people || ' คน)'
         else '⚠️ มีคนแจ้งโพสต์ไม่เหมาะสม (' || v_people || ' คน)' end,
    private.pet_th(v_post) || ': ' || left(new.reason, 100), '/admin');
  return new;
end $$;


create or replace function public.set_area_alerts(p_endpoint text, p_p256dh text, p_auth text, p_areas text[])
returns int language plpgsql security definer set search_path = public, private as $$
declare v_n int;
begin
  perform private.hit('area_alerts', 40, 2000, interval '1 hour');
  if not private.push_ok(p_endpoint, p_p256dh, p_auth) then raise exception 'invalid push subscription'; end if;
  -- เครื่องใหม่จาก IP เดียวกันสมัครได้ 10 เครื่องต่อวัน (กันสมัครปลอม)
  if coalesce(cardinality(p_areas), 0) > 0 and not exists (select 1 from area_subscriptions where endpoint = p_endpoint) then
    perform private.hit('area_new', 10, 1000, interval '24 hours');
  end if;
  delete from area_subscriptions where endpoint = p_endpoint;
  insert into area_subscriptions (endpoint, area, p256dh, auth)
  select p_endpoint, a, p_p256dh, p_auth
    from unnest(coalesce(p_areas, '{}')) as a
   where a in ('patong','karon','kata','rawai','chalong','wichit','town','rassada','kathu','cherng','thalang','maikhao')
   limit 12
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function private.push_on_post_body(p public.posts) returns void
language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v_url text := '/p/' || p.id::text;
  v_subs jsonb;
begin
  -- ส่งครบทุกเครื่อง ชุดละ 500 (เดิมส่งเฉพาะ 500 เครื่องล่าสุด สมัครปลอมเยอะ ๆ จึงเบียดคนจริงตกได้)
  if p.status in ('lost','found') then
    for v_subs in
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
        from (select endpoint, p256dh, auth, (row_number() over (order by created_at, endpoint) - 1) / 500 as g
                from area_subscriptions where area = p.area order by created_at, endpoint limit 5000) s
       group by s.g
    loop
      perform private.send_push(v_subs, private.push_title(p), private.push_body(p), v_url);
    end loop;
  end if;

  select jsonb_agg(distinct jsonb_build_object('endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth))
    into v_subs
    from private.matches_of(p) m
    join public.push_subscriptions ps on ps.post_id = m.id;
  perform private.send_push(v_subs,
    case p.status when 'found' then '🔔 มีคนเจอ' || private.pet_th(p) || ' อาจเป็นน้องของคุณ'
                  else '🔔 มีคนตามหา' || private.pet_th(p) || ' อาจเป็นตัวที่คุณเจอ' end,
    private.push_body(p) || E'\nแถว' || private.area_th(p.area) || ' · แตะดูรูปว่าใช่ตัวเดียวกันไหม',
    v_url);
exception when others then
  null;
end $$;


-- ---------- 7) เครื่องที่เชื่อถือหมดอายุ 7 วัน + ปิดสิทธิ์ฟังก์ชันภายใน ----------
do $$ begin
  perform cron.unschedule('tamha-trust-expire') where exists (select 1 from cron.job where jobname = 'tamha-trust-expire');
  perform cron.schedule('tamha-trust-expire', '17 * * * *', 'delete from private.trusted_ips where at < now() - interval ''7 days''');
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.allow_upload(text) to anon, authenticated, supabase_storage_admin;

notify pgrst, 'reload schema';
