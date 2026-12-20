-- 015: ปิดช่องโหว่ create_post ฉบับเก่า
-- ฟังก์ชันเก่าที่ไม่รับ p_photo_check ยังเรียกได้อยู่ ทำให้ข้ามการตรวจรูปได้
-- ไฟล์นี้ลบทุกฉบับ เหลือเฉพาะฉบับใหม่ (17 พารามิเตอร์) / รันซ้ำได้ / ไม่มีรหัสลับ
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'create_post' and p.pronargs <> 17
  loop
    execute 'drop function ' || r.sig;
  end loop;
end $$;
notify pgrst, 'reload schema';
