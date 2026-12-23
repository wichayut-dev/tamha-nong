-- แต่ละข้อคือสิ่งที่คนป่วนลองทำได้จริงด้วยคีย์สาธารณะ ข้อไหนทำสำเร็จ = เทสต์ไม่ผ่าน
set client_min_messages = notice;
create function public.t_ok(p boolean, p_name text) returns void language plpgsql as $$
begin
  if p is not true then raise exception 'not ok - %', p_name; end if;
  raise notice 'ok - %', p_name;
end $$;
create function public.t_ip(a text) returns void language sql as
$$ select set_config('request.headers', json_build_object('cf-connecting-ip', a)::text, false) $$;
create function public.t_photo(n text, proj text default 'eoezgwsoauilcgtxytjw') returns text language sql as
$$ select 'https://' || proj || '.supabase.co/storage/v1/object/public/pet-photos/2026-01-01/' || n || '.jpg' $$;
create function public.t_post(photo text, place text default null, descr text default 'หมาหาย', chk text default 'ok')
returns table (id uuid, tok text, pend boolean) language sql as
$$ select * from create_post('lost','dog','โมจิ','white','patong',7.9,98.3,descr,'0810000000','',photo,'','','',now(),place,chk,null) $$;
-- true ถ้าคำสั่งถูกปฏิเสธ
create function public.t_denied(q text) returns boolean language plpgsql as $$
declare n int;
begin
  execute q; get diagnostics n = row_count;
  return n = 0;
exception when others then return true; end $$;
insert into auth.users values ('00000000-0000-0000-0000-0000000000aa', 'admin@test');
insert into admins values ('00000000-0000-0000-0000-0000000000aa');

-- ===== ผู้ใช้ทั่วไป =====
set session authorization authenticator;
set role anon;
do $$
declare a record; b record; n int := 0; v text;
begin
  perform t_ip('10.0.0.1');
  select * into a from t_post(t_photo('photo-one'));
  perform t_ok(not a.pend, 'first post from a new device goes live');
  perform t_ok(t_denied(format('update posts set phone = ''0999999999'' where id = %L', a.id)), 'visitor cannot edit a post directly');
  perform t_ok(t_denied(format('delete from posts where id = %L', a.id)), 'visitor cannot delete a post directly');
  perform t_ok(t_denied('insert into posts(status,species,fur,area,lat,lng,description,phone) values (''lost'',''dog'',''white'',''patong'',7.9,98.3,''x'',''0810000000'')'), 'visitor cannot insert into the table directly');
  perform t_ok(t_denied('select * from post_secrets'), 'edit-token hashes are not readable');
  perform t_ok(not delete_post(a.id, 'wrong-token'), 'wrong edit token cannot delete');
  perform t_ok(not mark_home(a.id, 'wrong-token'), 'wrong edit token cannot close');
  perform t_ok(mark_home(a.id, a.tok), 'the owner can close the post');

  perform t_ip('10.0.0.2');
  perform t_ok(t_denied(format('select * from t_post(%L)', t_photo('photo-two', 'attackerproject'))), 'photo hosted on another Supabase project is rejected');
  perform t_ok(t_denied('select * from t_post(''javascript:alert(1)'')'), 'javascript: photo link is rejected');

  perform t_ip('10.0.0.3');
  perform t_ok((select pend from t_post(t_photo('photo-bad'), null, 'ส ล็ อ ต เครดิตดี')), 'spaced-out gambling spam waits for review');
  perform t_ok((select pend from t_post(t_photo('photo-warn'), null, 'หมาหาย', 'warn')), 'photo that failed the check waits for review');
  perform t_ok(not exists (select 1 from posts where photo_url = t_photo('photo-bad')), 'pending posts are invisible to visitors');

  perform t_ip('10.0.0.4');
  for i in 1..2 loop select * into b from t_post(t_photo('photo-del' || i)); perform delete_post(b.id, b.tok); end loop;
  perform t_ok((select pend from t_post(t_photo('photo-del3'))), 'deleting posts does not reset the daily allowance');

  for i in 1..9 loop
    perform t_ip('2001:db8:1:1::' || i);
    begin perform t_post(t_photo('photo-six' || i)); n := n + 1; exception when others then null; end;
  end loop;
  perform t_ok(n = 5, 'rotating IPv6 addresses stays inside the hourly limit');

  perform t_ip('10.0.0.5');
  select * into a from t_post(t_photo('photo-main'), t_photo('photo-place'));
  perform t_ok(not a.pend and (select place_photo_url is null from posts where id = a.id), 'post is live while its place photo waits for review');
  n := 0;
  for i in 1..6 loop begin insert into sightings(post_id, area, note) values (a.id, 'patong', 'x'); n := n + 1; exception when others then null; end; end loop;
  perform t_ok(n = 3, 'one device can report three sightings per post per hour');
  insert into reports(post_id, reason) values (a.id, 'x'); insert into reports(post_id, reason) values (a.id, 'x');
  perform t_ok(exists (select 1 from posts where id = a.id), 'one device reporting twice cannot hide a post');
  perform t_ip('10.0.0.6');
  insert into reports(post_id, reason) values (a.id, 'x');
  perform t_ok(not exists (select 1 from posts where id = a.id), 'reports from two devices hide an unapproved post');

  n := 0; perform t_ip('10.0.0.7');
  for i in 1..15 loop begin
    perform set_area_alerts('https://fcm.googleapis.com/x' || i, repeat('A', 87), repeat('B', 22), array['patong']); n := n + 1;
  exception when others then null; end; end loop;
  perform t_ok(n = 10, 'fake alert sign-ups are capped');
  perform t_ok(t_denied('select set_area_alerts(''https://evil.example/x'', repeat(''A'',87), repeat(''B'',22), array[''patong''])'), 'alerts only go to real push services');
  perform t_ok(t_denied('select * from admin_held_photos()'), 'visitor cannot list held photos');
end $$;
reset role; reset session authorization;

-- ===== ที่เก็บรูป =====
set session authorization supabase_storage_admin;
set role anon;
do $$ begin
  perform t_ip('10.0.0.8');
  perform t_ok(t_denied('insert into storage.objects(bucket_id,name) values (''pet-photos'',''2026-01-01/photo-main-t.jpg'')'), 'nobody can add a thumbnail to a photo already in use');
  perform t_ok(t_denied('insert into storage.objects(bucket_id,name) values (''pet-photos'',''2026-01-01/evil-page.html'')'), 'only image file names can be uploaded');
  perform t_ok(not t_denied('insert into storage.objects(bucket_id,name) values (''pet-photos'',''2026-01-01/brand-new.jpg'')'), 'a new photo can be uploaded');
end $$;
reset role; reset session authorization;

-- ===== ผู้ใช้ที่ล็อกอินแต่ไม่ใช่แอดมิน / แอดมิน =====
set session authorization authenticator;
set role authenticated;
do $$
declare v uuid;
begin
  perform set_config('request.uid', '00000000-0000-0000-0000-0000000000bb', false);
  perform t_ok(t_denied('update posts set hidden = true'), 'a signed-in non-admin cannot hide posts');
  perform t_ok((select count(*) = 0 from admin_held_photos()), 'a signed-in non-admin sees no held photos');
  perform set_config('request.uid', '00000000-0000-0000-0000-0000000000aa', false);
  select id into v from posts where photo_url = t_photo('photo-main');
  perform admin_review_place(v, true);
  perform t_ok((select place_photo_url is not null from posts where id = v), 'the admin can approve a place photo');
end $$;
reset role; reset session authorization;

-- ===== ลบไฟล์รูปที่ไม่มีประกาศใช้ (024) =====
insert into storage.objects(bucket_id, name, created_at) values
  ('pet-photos', '2026-01-02/orphan-old.jpg',   now() - interval '2 days'),
  ('pet-photos', '2026-01-02/orphan-old-t.jpg', now() - interval '2 days'),
  ('pet-photos', '2026-01-02/orphan-new.jpg',   now()),
  ('pet-photos', 'notes/keep-me.txt',           now() - interval '2 days'),
  ('pet-photos', '2026-01-01/photo-main.jpg',   now() - interval '2 days'),
  ('pet-photos', '2026-01-01/photo-main-t.jpg', now() - interval '2 days')
  on conflict (bucket_id, name) do update set created_at = excluded.created_at;
set session authorization authenticator;
set role anon;
do $$ begin
  perform t_ok(t_denied('select * from admin_unused_photos()'), 'visitor cannot list photo files');
end $$;
reset role; set role authenticated;
do $$
declare a text[]; n int;
begin
  perform set_config('request.uid', '00000000-0000-0000-0000-0000000000bb', false);
  perform t_ok((select count(*) = 0 from admin_unused_photos()), 'a signed-in non-admin sees no photo files');
  delete from storage.objects where bucket_id = 'pet-photos'; get diagnostics n = row_count;
  perform t_ok(n = 0, 'a signed-in non-admin cannot delete photo files');
  perform set_config('request.uid', '00000000-0000-0000-0000-0000000000aa', false);
  select array_agg(name) into a from admin_unused_photos();
  perform t_ok(a @> array['2026-01-02/orphan-old.jpg', '2026-01-02/orphan-old-t.jpg'], 'the admin sees leftover photos with their thumbnails');
  perform t_ok(not a && array['2026-01-01/photo-main.jpg', '2026-01-01/photo-main-t.jpg'], 'photos still used by a post are never listed');
  perform t_ok(not a && array['2026-01-02/orphan-new.jpg', 'notes/keep-me.txt'], 'fresh uploads and other files are left alone');
  select array_agg(name) into a from admin_unused_photos(array[t_photo('photo-main'), 'https://x/pet-photos/2026-01-02/orphan-new.jpg']);
  perform t_ok(a = array['2026-01-02/orphan-new.jpg'], 'asking by link still skips a photo in use');
  delete from posts where photo_url = t_photo('photo-main');
  select array_agg(name) into a from admin_unused_photos(array[t_photo('photo-main')]);
  perform t_ok(array_length(a, 1) = 2, 'after its post is deleted, the photo and thumbnail can go');
  delete from storage.objects where bucket_id = 'pet-photos' and name = any(a); get diagnostics n = row_count;
  perform t_ok(n = 2, 'the admin can delete those files');
end $$;
reset role; reset session authorization;

-- ===== เจ้าของแก้ประกาศ (025) =====
do $$ begin perform set_config('request.uid', '', false); end $$;
set session authorization authenticator;
set role anon;
do $$
declare a record; p record;
begin
  perform t_ip('10.0.9.1');
  select * into a from create_post('lost','dog','เดิม','white','patong',7.89,98.29,'รายละเอียดเดิม','0800000000','5000',t_photo('edit-main'),null,null,null,now(),null,'ok',null);
  perform t_ok(edit_post(a.id, a.edit_token, 'ใหม่', 'ปลอกคอแดง', 'เก่ง', '081-111-1111', 'keng'), 'the owner can edit their post');
  select * into p from posts where id = a.id;
  perform t_ok(p.name = 'ใหม่' and p.phone = '081-111-1111' and p.edited_at is not null, 'the edit is saved and marked');
  perform t_ok(p.reward = '5000' and p.photo_url = t_photo('edit-main') and p.status = 'lost', 'reward, photo and status stay locked');
  perform t_ok(not edit_post(a.id, 'wrong', 'x', 'x', null, '0811111111', null), 'a wrong token cannot edit');
  perform t_ok(t_denied(format('select edit_post(%L,%L,''x'',''เว็บตรง สล็อต'',null,''0811111111'',null)', a.id, a.edit_token)), 'spam text is refused in an edit');
  perform t_ok(t_denied(format('select edit_post(%L,%L,''x'',''ok'',null,''abc'',null)', a.id, a.edit_token)), 'a bad phone number is refused in an edit');
  perform t_ok((select description = 'ปลอกคอแดง' from posts where id = a.id), 'a refused edit changes nothing');
  perform t_ok(t_denied(format('update posts set reward = ''1'' where id = %L', a.id)), 'the reward cannot be changed directly');
  perform mark_home(a.id, a.edit_token);
  perform t_ok(not edit_post(a.id, a.edit_token, 'x', 'x', null, '0811111111', null), 'a closed post cannot be edited');
end $$;
reset role; reset session authorization;
