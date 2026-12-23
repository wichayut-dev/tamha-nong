-- 025: เจ้าของแก้ประกาศตัวเองได้ (ชื่อน้อง ลักษณะเด่น ชื่อผู้ติดต่อ เบอร์ LINE)
-- ล็อกไว้ แก้ไม่ได้: รางวัล รูป จุดที่หาย วันเวลา สถานะ
-- วิธีใช้: Supabase → SQL Editor → วางทั้งไฟล์ → Run (รันซ้ำได้)
alter table public.posts add column if not exists edited_at timestamptz;

create or replace function public.edit_post(
  p_id uuid, p_token text, p_name text, p_description text, p_contact_name text, p_phone text, p_line_id text
) returns boolean
language plpgsql security definer set search_path = public, extensions, private as $$
begin
  perform private.hit('token', 20, 2000, interval '1 hour');
  if not exists (select 1 from post_secrets s where s.post_id = p_id and s.token_hash = crypt(p_token, s.token_hash)) then
    return false;
  end if;
  perform private.hit('edit', 10, 500, interval '1 hour');
  if coalesce(trim(p_description), '') = '' or length(p_description) > 300 then raise exception 'edit_invalid'; end if;
  if coalesce(trim(p_phone), '') !~ '^[0-9+ -]{9,15}$' then raise exception 'edit_invalid'; end if;
  if length(p_name) > 40 or length(p_contact_name) > 60 then raise exception 'edit_invalid'; end if;
  -- ข้อความไม่เหมาะสม: ไม่บันทึก ประกาศเดิมยังอยู่เหมือนเดิม
  if private.bad_text(concat_ws(' ', p_name, p_description, p_contact_name, p_line_id)) then raise exception 'edit_bad_text'; end if;
  update posts set name = nullif(trim(p_name), ''), description = trim(p_description),
                   contact_name = nullif(trim(p_contact_name), ''), phone = trim(p_phone),
                   line_id = nullif(trim(p_line_id), ''), edited_at = now()
   where id = p_id and status <> 'home';
  return found;
end $$;
revoke all on function public.edit_post(uuid, text, text, text, text, text, text) from public;
grant execute on function public.edit_post(uuid, text, text, text, text, text, text) to anon, authenticated;

-- ตรวจผล: ควรขึ้นว่า พร้อมใช้
select case when to_regprocedure('public.edit_post(uuid,text,text,text,text,text,text)') is not null then 'พร้อมใช้' else 'ยังไม่สำเร็จ' end as "ปุ่มแก้ไขประกาศ";
