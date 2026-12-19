-- 011: กันโพสต์ป่วน + แจ้งเตือนแอดมิน + แจ้งเตือนน้องหายใกล้บ้าน
-- ต้องรัน 010_push.sql มาก่อน
-- วิธีใช้: แก้ PUT_YOUR_PUSH_SECRET (มีที่เดียว ในฟังก์ชัน private.send_push) ให้ตรงกับ PUSH_SECRET ใน Vercel
--          แล้วรันทั้งไฟล์ใน Supabase > SQL Editor (รันซ้ำได้)

-- ---------- ตัวช่วย: ส่ง push ผ่านเว็บ (ใช้ร่วมกันทุกแบบ) ----------
create or replace function private.send_push(p_subs jsonb, p_title text, p_body text, p_url text)
returns void language plpgsql security definer set search_path = public, private, extensions as $$
begin
  if p_subs is null or jsonb_array_length(p_subs) = 0 then return; end if;
  perform net.http_post(
    url := 'https://tamha-nong.vercel.app/api/push/notify',
    body := jsonb_build_object('title', p_title, 'body', coalesce(p_body, ''), 'url', p_url, 'subs', p_subs),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', 'PUT_YOUR_PUSH_SECRET')
  );
exception when others then
  null; -- ส่งไม่ได้ก็ไม่เป็นไร งานหลักต้องสำเร็จ
end $$;
revoke all on function private.send_push(jsonb, text, text, text) from public;

create or replace function private.area_th(p_area text) returns text language sql immutable as $$
  select case p_area
    when 'patong' then 'ป่าตอง' when 'karon' then 'กะรน' when 'kata' then 'กะตะ' when 'rawai' then 'ราไวย์'
    when 'chalong' then 'ฉลอง' when 'wichit' then 'วิชิต' when 'town' then 'เมืองภูเก็ต' when 'rassada' then 'รัษฎา'
    when 'kathu' then 'กะทู้' when 'cherng' then 'เชิงทะเล' when 'thalang' then 'ถลาง' when 'maikhao' then 'ไม้ขาว'
    else 'ภูเก็ต' end $$;

create or replace function private.pet_th(p public.posts) returns text language sql stable as $$
  select coalesce('น้อง' || nullif(trim(p.name), ''),
    case p.species when 'dog' then 'สุนัข' when 'cat' then 'แมว' else 'สัตว์เลี้ยง' end) $$;

-- ปลายทางของบริการแจ้งเตือนจริงเท่านั้น (เหมือนใน 010)
create or replace function private.push_ok(p_endpoint text, p_p256dh text, p_auth text) returns boolean language sql immutable as $$
  select p_endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'
     and char_length(p_endpoint) <= 800
     and p_p256dh ~ '^[A-Za-z0-9_=-]{80,100}$'
     and p_auth ~ '^[A-Za-z0-9_=-]{16,30}$' $$;

-- =====================================================================
-- 1) ซ่อนประกาศอัตโนมัติเมื่อถูกแจ้งจาก 3 คน (นับจาก IP ต่างกัน ภายใน 7 วัน)
-- =====================================================================
alter table public.reports add column if not exists ip_hash text;

create or replace function private.before_report() returns trigger
language plpgsql security definer set search_path = public, private, extensions as $$
begin
  perform private.hit('report', 10, 300, interval '1 hour');
  if session_user = 'authenticator' then new.created_at := now(); end if;
  new.ip_hash := encode(digest(coalesce(private.req_ip(), 'none'), 'sha256'), 'hex');
  return new;
end $$;
drop trigger if exists reports_guard on public.reports;
create trigger reports_guard before insert on public.reports for each row execute function private.before_report();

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
  if v_people >= 3 and not v_post.hidden then
    update posts set hidden = true where id = new.post_id;
    v_hidden := true;
  end if;
  perform private.send_push(
    (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)) from admin_push_subscriptions),
    case when v_hidden then 'ซ่อนประกาศอัตโนมัติแล้ว (ถูกแจ้ง ' || v_people || ' คน)' else 'มีคนแจ้งโพสต์ไม่เหมาะสม' end,
    private.pet_th(v_post) || ': ' || left(new.reason, 100),
    '/admin');
  return new;
end $$;
drop trigger if exists reports_after on public.reports;
create trigger reports_after after insert on public.reports for each row execute function private.after_report();

-- =====================================================================
-- 2) แจ้งเตือนเข้ามือถือแอดมิน: มีประกาศใหม่ / มีคนแจ้งโพสต์
-- =====================================================================
create table if not exists public.admin_push_subscriptions (
  endpoint   text primary key,
  created_at timestamptz not null default now(),
  user_id    uuid,
  p256dh     text not null,
  auth       text not null
);
alter table public.admin_push_subscriptions enable row level security;
revoke all on public.admin_push_subscriptions from anon, authenticated;

create or replace function public.subscribe_admin_push(p_endpoint text, p_p256dh text, p_auth text)
returns boolean language plpgsql security definer set search_path = public, private as $$
begin
  if not coalesce(public.is_admin(), false) then return false; end if;
  if not private.push_ok(p_endpoint, p_p256dh, p_auth) then raise exception 'invalid push subscription'; end if;
  insert into admin_push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  return true;
end $$;
revoke all on function public.subscribe_admin_push(text, text, text) from public;
grant execute on function public.subscribe_admin_push(text, text, text) to authenticated;

-- =====================================================================
-- 3) แจ้งเตือนน้องหายใกล้บ้าน (ใครก็สมัครได้ ไม่ต้องมีบัญชี)
-- =====================================================================
create table if not exists public.area_subscriptions (
  endpoint   text not null,
  area       text not null,
  created_at timestamptz not null default now(),
  p256dh     text not null,
  auth       text not null,
  primary key (endpoint, area)
);
create index if not exists area_subscriptions_area_idx on public.area_subscriptions (area, created_at desc);
alter table public.area_subscriptions enable row level security;
revoke all on public.area_subscriptions from anon, authenticated;

-- ตั้งพื้นที่ที่อยากรับแจ้งเตือน (ส่งรายการว่าง = เลิกรับทั้งหมด)
create or replace function public.set_area_alerts(p_endpoint text, p_p256dh text, p_auth text, p_areas text[])
returns int language plpgsql security definer set search_path = public, private as $$
declare v_n int;
begin
  perform private.hit('area_alerts', 20, 2000, interval '1 hour');
  if not private.push_ok(p_endpoint, p_p256dh, p_auth) then raise exception 'invalid push subscription'; end if;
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
revoke all on function public.set_area_alerts(text, text, text, text[]) from public;
grant execute on function public.set_area_alerts(text, text, text, text[]) to anon, authenticated;

-- =====================================================================
-- 4) มีประกาศใหม่ -> แจ้งแอดมิน + (ถ้าเป็นน้องหาย) แจ้งคนที่สมัครพื้นที่นั้น
-- =====================================================================
create or replace function private.push_on_post() returns trigger
language plpgsql security definer set search_path = public, private, extensions as $$
declare v_url text := '/p/' || new.id::text;
begin
  if new.hidden then return new; end if;
  perform private.send_push(
    (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)) from admin_push_subscriptions),
    'ประกาศใหม่: ' || case new.status when 'found' then 'พบ' else 'หาย' end || ' ' || private.pet_th(new),
    private.area_th(new.area) || ' ' || left(coalesce(new.description, ''), 80),
    v_url);
  if new.status = 'lost' then
    perform private.send_push(
      (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth))
         from (select endpoint, p256dh, auth from area_subscriptions
                where area = new.area order by created_at desc limit 500) s),
      private.pet_th(new) || 'หายแถว' || private.area_th(new.area),
      coalesce(nullif(left(trim(new.description), 100), ''), 'แตะเพื่อดูรูปและจุดที่หาย ถ้าเห็นช่วยแจ้งเจ้าของด้วย'),
      v_url);
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists posts_push on public.posts;
create trigger posts_push after insert on public.posts for each row execute function private.push_on_post();
