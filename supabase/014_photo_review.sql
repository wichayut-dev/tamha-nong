-- 014: ให้ฐานข้อมูลเป็นคนตัดสินว่ารูปผ่านไหม ไม่ใช่เครื่องของผู้ใช้
-- เหตุผล: การตรวจรูปทำในเบราว์เซอร์ ผู้ใช้ปิดหรือโกหกได้ ฝั่งเว็บจึงกันคนตั้งใจกวนไม่ได้
-- กติกา: ประกาศที่มีรูปและผลตรวจไม่ใช่ 'ok' จะถูกซ่อนทันทีที่สร้าง รอผู้ดูแลกด "แสดง" ใน /admin
--        ประกาศที่ไม่ใส่รูป หรือรูปผ่านการตรวจ ขึ้นเว็บทันทีเหมือนเดิม
-- ต้องรัน 012 และ 013 มาก่อน / รันซ้ำได้ / ไม่มีรหัสลับในไฟล์นี้

alter table public.posts add column if not exists photo_check text;
comment on column public.posts.photo_check is 'ผลตรวจรูปจากเบราว์เซอร์: ok, warn, block, unknown, none(ไม่มีรูป)';

-- ---------- 1) ให้ create_post กำหนด hidden เองได้ ----------
-- เดิม trigger บังคับ hidden = false ทุกครั้ง ตอนนี้ปล่อยให้ค่าที่ create_post ส่งมามีผล
-- ปลอดภัยเพราะ anon/authenticated ไม่มีสิทธิ์ insert ตรง ๆ อยู่แล้ว (007) ทางเดียวคือผ่าน create_post
create or replace function private.before_post() returns trigger
language plpgsql security definer set search_path = public, private as $$
begin
  if tg_op = 'INSERT' and session_user = 'authenticator' and not public.is_admin() then
    perform private.hit('post', 5, 200, interval '1 hour');
    new.created_at := now();
    new.hidden := coalesce(new.hidden, false);
  end if;
  return new;
end $$;

-- ---------- 2) create_post รับผลตรวจรูป แล้วตัดสินเองว่าจะซ่อนไหม ----------
drop function if exists public.create_post(text,text,text,text,text,double precision,double precision,text,text,text,text,text,text,text,timestamptz,text);
create or replace function public.create_post(
  p_status text, p_species text, p_name text, p_fur text, p_area text,
  p_lat double precision, p_lng double precision, p_description text,
  p_phone text, p_reward text, p_photo_url text,
  p_contact_name text, p_line_id text, p_species_other text, p_happened_at timestamptz,
  p_place_photo_url text, p_photo_check text default null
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
                     photo_url, contact_name, line_id, happened_at, place_photo_url, photo_check, hidden)
  values (p_status, p_species, case when p_species = 'other' then nullif(trim(p_species_other),'') end,
          nullif(trim(p_name),''), p_fur, p_area, p_lat, p_lng,
          trim(p_description), trim(p_phone), nullif(trim(p_reward),''), p_photo_url,
          nullif(trim(p_contact_name),''), nullif(trim(p_line_id),''),
          least(coalesce(p_happened_at, now()), now()), p_place_photo_url, v_check, v_hidden)
  returning posts.id into v_id;
  insert into post_secrets (post_id, token_hash) values (v_id, crypt(v_token, gen_salt('bf')));
  return query select v_id, v_token, v_hidden;
end $$;
revoke all on function public.create_post(text,text,text,text,text,double precision,double precision,text,text,text,text,text,text,text,timestamptz,text,text) from public;
grant execute on function public.create_post(text,text,text,text,text,double precision,double precision,text,text,text,text,text,text,text,timestamptz,text,text) to anon, authenticated;

-- ---------- 3) ประกาศที่รอตรวจ: แจ้งผู้ดูแลอย่างเดียว ไม่กวนคนทั้งพื้นที่ ----------
create or replace function private.push_on_post() returns trigger
language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v_url text := '/p/' || new.id::text;
  v_subs jsonb;
  v_admins jsonb := (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth))
                       from admin_push_subscriptions);
begin
  if new.hidden then
    -- ซ่อนเพราะรูปไม่ผ่านการตรวจ: บอกผู้ดูแลให้เข้าไปดู
    if new.photo_check is distinct from 'ok' and new.photo_url is not null then
      perform private.send_push(v_admins,
        'ประกาศใหม่รอตรวจรูป',
        private.pet_th(new) || ' ' || private.area_th(new.area) || ' แตะดูรูปแล้วกดแสดงหรือลบ',
        '/admin');
    end if;
    return new;
  end if;

  perform private.send_push(v_admins,
    'ประกาศใหม่: ' || case new.status when 'found' then 'พบ' else 'หาย' end || ' ' || private.pet_th(new),
    private.area_th(new.area) || ' ' || left(coalesce(new.description, ''), 80),
    v_url);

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

-- ตัวส่งแจ้งเตือนของประกาศที่เพิ่งได้รับอนุมัติ (พื้นที่ + จับคู่ ไม่ต้องแจ้งผู้ดูแลซ้ำ)
create or replace function private.push_on_post_body(p public.posts) returns void
language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v_url text := '/p/' || p.id::text;
  v_subs jsonb;
begin
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth))
    into v_subs
    from (select endpoint, p256dh, auth from area_subscriptions
           where area = p.area order by created_at desc limit 500) s;
  if p.status = 'lost' then
    perform private.send_push(v_subs,
      private.pet_th(p) || 'หายแถว' || private.area_th(p.area),
      coalesce(nullif(left(trim(p.description), 100), ''), 'แตะเพื่อดูรูปและจุดที่หาย ถ้าเห็นช่วยแจ้งเจ้าของด้วย'),
      v_url);
  elsif p.status = 'found' then
    perform private.send_push(v_subs,
      'มีคนเจอ' || private.pet_th(p) || 'แถว' || private.area_th(p.area),
      coalesce(nullif(left(trim(p.description), 100), ''), 'แตะดูรูป เผื่อเป็นน้องของคนที่คุณรู้จัก'),
      v_url);
  end if;

  select jsonb_agg(distinct jsonb_build_object('endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth))
    into v_subs
    from private.matches_of(p) m
    join public.push_subscriptions ps on ps.post_id = m.id;
  perform private.send_push(v_subs,
    case p.status when 'found' then 'มีคนเจอ' || private.pet_th(p) || ' อาจเป็นน้องของคุณ'
                  else 'มีคนตามหา' || private.pet_th(p) || ' อาจเป็นตัวที่คุณเจอ' end,
    private.area_th(p.area) || ' แตะดูรูปว่าใช่น้องตัวเดียวกันไหม',
    v_url);
exception when others then
  null;
end $$;


-- ---------- 4) พอผู้ดูแลกด "แสดง" ให้แจ้งเตือนตามปกติย้อนหลัง ----------
create or replace function private.push_on_approve() returns trigger
language plpgsql security definer set search_path = public, private, extensions as $$
begin
  -- เปลี่ยนจากซ่อนเป็นแสดง และเป็นประกาศที่เคยรอตรวจรูป
  if old.hidden and not new.hidden and new.photo_check is distinct from 'ok' then
    perform private.push_on_post_body(new);
  end if;
  return new;
end $$;

drop trigger if exists posts_approve on public.posts;
create trigger posts_approve after update of hidden on public.posts
  for each row execute function private.push_on_approve();

notify pgrst, 'reload schema';
