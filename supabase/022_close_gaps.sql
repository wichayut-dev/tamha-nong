-- 022: ปิดช่องโหว่ที่เหลือ  /  ต้องรัน 018-021 ก่อน  /  รันซ้ำได้
-- 1) คำต้องห้ามที่เขียนเลี่ยง เช่น "ส ล็ อ ต", "เ.ว็.บ.ต.ร.ง", "c a s i n o" ถูกจับได้แล้ว
-- 2) ประกาศจากเครื่องใหม่: ขึ้นเว็บทันทีเหมือนเดิม แต่แจ้งเตือนคนในพื้นที่หลัง 10 นาที
--    ถ้าผู้ดูแลกดซ่อนหรือลบภายใน 10 นาที จะไม่มีใครได้รับแจ้งเตือนโพสต์ป่วนนั้นเลย
-- ต้องเปิดส่วนเสริม pg_cron (บรรทัดแรกด้านล่างเปิดให้) ถ้า error ที่บรรทัดนั้น:
--    Supabase > Database > Extensions > ค้น pg_cron > เปิด แล้วรันไฟล์นี้ใหม่

create extension if not exists pg_cron;

-- 1) กรองคำ: เช็กข้อความเดิม + ข้อความที่ลบช่องว่าง จุด ขีด อักษรล่องหน ออกแล้ว
create or replace function private.bad_text(p text) returns boolean language sql immutable as $$
  select coalesce(p, '') ~* '(https?://|www\.|\.com\b|\.net\b|\.xyz\b|bit\.ly|t\.me/|สล็อต|บาคาร่า|คาสิโน|แทงบอล|เว็บตรง|เครดิตฟรี|slot|casino|porn|xxx|เย็ด|ควย|หี|เหี้ย|สัส|fuck)'
      or regexp_replace(lower(coalesce(p, '')), '[\s\.\-_*·•,/\\|''"`~^+=()\[\]{}<>!?:;\u200b\u200c\u200d\u2060\ufeff]+', '', 'g')
         ~ '(สล็อต|สลอต|บาคาร่า|บาคารา|คาสิโน|แทงบอล|เว็บตรง|เวบตรง|เครดิตฟรี|ฝากถอน|slot|casino|baccarat|porn|เย็ด|ควย|เหี้ย|fuck|bitly|wwwhttp|https|http)'
$$;

-- 2) คิวแจ้งเตือนที่รอ 10 นาที
create table if not exists private.delayed_push (
  post_id uuid primary key references public.posts(id) on delete cascade,
  due_at timestamptz not null
);

create or replace function private.flush_delayed_push() returns void
language plpgsql security definer set search_path = public, private, extensions as $$
declare r record;
begin
  for r in delete from private.delayed_push d where d.due_at <= now() returning d.post_id loop
    perform private.push_on_post_body(p) from posts p where p.id = r.post_id and not p.hidden;
  end loop;
exception when others then null;
end $$;

do $$ begin
  perform cron.unschedule('tamha-delayed-push') where exists (select 1 from cron.job where jobname = 'tamha-delayed-push');
  perform cron.schedule('tamha-delayed-push', '* * * * *', 'select private.flush_delayed_push()');
end $$;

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
  if v_new then
    -- เครื่องใหม่: แจ้งเตือนพื้นที่หลัง 10 นาที ให้ผู้ดูแลมีเวลากดซ่อนถ้าเป็นโพสต์ป่วน
    insert into private.delayed_push (post_id, due_at) values (new.id, now() + interval '10 minutes')
      on conflict (post_id) do nothing;
  else
    perform private.push_on_post_body(new);
  end if;
  return new;
exception when others then
  return new;
end $$;


notify pgrst, 'reload schema';
