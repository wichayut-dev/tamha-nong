-- 018: ปิดช่องโหว่ข้ามการตรวจรูป และกันคนป่วน
-- 1) ผลตรวจรูปจากเบราว์เซอร์ปลอมได้ จึงเชื่อเฉพาะ "เครื่องที่ผู้ดูแลเคยอนุมัติโพสต์แล้ว" (นับจาก IP)
--    โพสต์จากเครื่องใหม่ (มีรูปหรือไม่มีก็ตาม) ซ่อนไว้รอผู้ดูแลกดแสดงก่อนเสมอ
-- 2) แจ้ง "เห็นน้อง" ที่แนบรูปจากเครื่องใหม่ ซ่อนรอตรวจ / แจ้งเตือนเจ้าของไม่เกิน 1 ครั้งต่อ 10 นาที
-- 3) ซ่อนอัตโนมัติจากการถูกรายงาน ต้อง 5 IP และไม่ใช้กับโพสต์ที่ผู้ดูแลอนุมัติแล้ว
-- 4) เพดานรวมทั้งเว็บสูงขึ้น (โพสต์ป่วนไปกองรอตรวจ ไม่ขึ้นเว็บ จึงไม่ต้องตั้งเพดานต่ำ)
-- รันซ้ำได้

create extension if not exists pgcrypto with schema extensions;

create or replace function private.ip_hash() returns text language sql stable
set search_path = private, public, extensions as $$
  select encode(digest(coalesce(private.req_ip(), 'none')::text, 'sha256'::text), 'hex') $$;

create table if not exists private.trusted_ips (ip_hash text primary key, at timestamptz not null default now());
create table if not exists private.post_meta (post_id uuid primary key references public.posts(id) on delete cascade, ip_hash text not null);

alter table public.posts add column if not exists pending boolean not null default false;
alter table public.posts add column if not exists approved boolean not null default false;
-- โพสต์ที่แสดงอยู่ตอนนี้ ถือว่าผ่านแล้ว
update public.posts set approved = true where hidden = false and approved = false;

-- ---------- 1) ลงประกาศ ----------
create or replace function private.before_post() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if tg_op = 'INSERT' and session_user = 'authenticator' and not public.is_admin() then
    perform private.hit('post', 5, 1000, interval '1 hour');
    new.created_at := now();
    new.hidden := coalesce(new.hidden, false);
  end if;
  return new;
end $$;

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
  v_hidden boolean;
begin
  if p_status not in ('lost','found') then raise exception 'status must be lost or found'; end if;
  if p_fur is null or trim(p_fur) = '' then raise exception 'fur_required'; end if;
  if p_area is null or trim(p_area) = '' then raise exception 'area_required'; end if;
  if p_status = 'lost' and (p_photo_url is null or trim(p_photo_url) = '') then raise exception 'photo_required'; end if;
  if p_breed is not null and p_breed !~ '^[a-z]{2,20}$' then raise exception 'breed_invalid'; end if;
  if v_check not in ('ok','warn','block','unknown','none') then v_check := 'unknown'; end if;
  if p_photo_url is null then v_check := 'none'; end if;
  -- เครื่องใหม่: รอตรวจเสมอ / เครื่องที่เชื่อได้: รอตรวจเฉพาะรูปที่ระบบไม่มั่นใจ
  v_hidden := not v_trusted or (p_photo_url is not null and v_check <> 'ok');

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

-- แจ้งผู้ดูแลเมื่อมีโพสต์รอตรวจ (ทุกเหตุผล)
create or replace function private.push_on_post() returns trigger
language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v_url text := '/p/' || new.id::text;
  v_admins jsonb := (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth))
                       from admin_push_subscriptions);
begin
  if new.hidden then
    perform private.send_push(v_admins,
      '🟡 รอตรวจ: ' || private.pet_th(new) || ' · ' || private.area_th(new.area),
      private.push_body(new) || E'\nแตะเพื่อดูแล้วกดแสดงหรือลบ',
      '/admin');
    return new;
  end if;
  perform private.send_push(v_admins, 'ประกาศใหม่ · ' || private.push_title(new), private.push_body(new), v_url);
  perform private.push_on_post_body(new);
  return new;
exception when others then
  return new;
end $$;

-- ผู้ดูแลกด "แสดง" โพสต์ที่รอตรวจ: ส่งแจ้งเตือนตามพื้นที่ จำว่าอนุมัติแล้ว และเชื่อเครื่องนั้นต่อจากนี้
create or replace function private.push_on_approve() returns trigger
language plpgsql security definer set search_path = public, private, extensions as $$
begin
  if old.hidden and not new.hidden then
    if old.pending then
      perform private.push_on_post_body(new);
      insert into private.trusted_ips (ip_hash)
        select m.ip_hash from private.post_meta m where m.post_id = new.id
        on conflict do nothing;
    end if;
    update public.posts set pending = false, approved = true where id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists posts_approve on public.posts;
create trigger posts_approve after update of hidden on public.posts
  for each row execute function private.push_on_approve();

-- ---------- 2) แจ้งว่าเห็นน้อง ----------
alter table public.sightings add column if not exists hidden boolean not null default false;

create or replace function private.before_sighting() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  perform private.hit('sighting', 8, 600, interval '1 hour');
  if session_user = 'authenticator' then
    new.created_at := now();
    -- รูปจากเครื่องที่ยังไม่เคยได้รับอนุมัติ ซ่อนรอตรวจ
    new.hidden := new.photo_url is not null and not public.is_admin()
      and not exists (select 1 from private.trusted_ips t where t.ip_hash = private.ip_hash());
  end if;
  new.seen_at := least(greatest(coalesce(new.seen_at, now()), now() - interval '30 days'), now());
  if not exists (select 1 from posts p where p.id = new.post_id and p.hidden = false) then
    raise exception 'post not found';
  end if;
  return new;
end $$;

drop policy if exists "sightings readable" on public.sightings;
create policy "sightings readable" on public.sightings for select
  using ((hidden = false or public.is_admin()) and exists (select 1 from public.posts p where p.id = post_id));

grant update (hidden) on public.sightings to authenticated;
drop policy if exists "sightings admin update" on public.sightings;
create policy "sightings admin update" on public.sightings for update
  using (public.is_admin()) with check (public.is_admin());

-- แจ้งเจ้าของ: เฉพาะที่แสดงอยู่ และไม่เกิน 1 ครั้งต่อ 10 นาทีต่อประกาศ
create or replace function private.sighting_push(s public.sightings) returns void
language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v_post public.posts;
begin
  if exists (select 1 from sightings x where x.post_id = s.post_id and x.id <> s.id and not x.hidden
             and x.created_at > now() - interval '10 minutes') then return; end if;
  select * into v_post from posts where id = s.post_id;
  perform private.send_push(
    (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth))
       from push_subscriptions where post_id = s.post_id),
    '👀 มีคนเห็น' || private.pet_th(v_post) || ' · แถว' || private.area_th(s.area),
    concat_ws(E'\n', 'เห็นเมื่อ ' || private.when_th(s.seen_at), nullif(left(trim(coalesce(s.note,'')), 100), ''), 'แตะเพื่อดูจุดที่เห็น'),
    '/p/' || s.post_id::text);
exception when others then null;
end $$;

create or replace function private.push_on_sighting() returns trigger
language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v_admins jsonb := (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth))
                       from admin_push_subscriptions);
begin
  if tg_op = 'INSERT' then
    if new.hidden then
      perform private.send_push(v_admins, '🟡 รอตรวจ: รูป "เห็นน้อง"',
        'แถว' || private.area_th(new.area) || ' · แตะเพื่อดูแล้วกดแสดงหรือลบ', '/admin');
    else
      perform private.sighting_push(new);
    end if;
  elsif old.hidden and not new.hidden then
    perform private.sighting_push(new);
    insert into private.trusted_ips (ip_hash)
      select ip_hash from private.sighting_ips where sighting_id = new.id on conflict do nothing;
  end if;
  return new;
exception when others then
  return new;
end $$;

create table if not exists private.sighting_ips (sighting_id uuid primary key, ip_hash text not null);
create or replace function private.after_sighting_ip() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  insert into private.sighting_ips (sighting_id, ip_hash) values (new.id, private.ip_hash()) on conflict do nothing;
  return new;
end $$;
drop trigger if exists sightings_ip on public.sightings;
create trigger sightings_ip after insert on public.sightings for each row execute function private.after_sighting_ip();

drop trigger if exists sightings_push on public.sightings;
create trigger sightings_push after insert or update of hidden on public.sightings
  for each row execute function private.push_on_sighting();

-- ---------- 3) รายงานโพสต์ ----------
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
  -- โพสต์ที่ผู้ดูแลอนุมัติแล้วไม่ถูกซ่อนอัตโนมัติ (ผู้ดูแลตัดสินเอง)
  if v_people >= 5 and not v_post.hidden and not v_post.approved then
    update posts set hidden = true where id = new.post_id;
    v_hidden := true;
  end if;
  perform private.send_push(
    (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)) from admin_push_subscriptions),
    case when v_hidden then '⚠️ ซ่อนประกาศอัตโนมัติ (ถูกแจ้ง ' || v_people || ' คน)'
         else '⚠️ มีคนแจ้งโพสต์ไม่เหมาะสม (' || v_people || ' คน)' end,
    private.pet_th(v_post) || ': ' || left(new.reason, 100),
    '/admin');
  return new;
end $$;

notify pgrst, 'reload schema';
