-- 017: ข้อความแจ้งเตือนอ่านง่ายขึ้น เว้นวรรคถูก และมีรายละเอียดสำคัญ
-- หัวข้อ: "🔴 น้องข้าวมันไก่ หาย · แถวเมืองภูเก็ต"
-- เนื้อหา: "สุนัข · สีขาว · ชิสุ / หายเมื่อ 20 ธ.ค. 14:30 / ค่าตอบแทน ... / รายละเอียดสั้น ๆ"
-- รันได้ซ้ำ ไม่แตะข้อมูลเดิม

create or replace function private.fur_th(p_fur text) returns text language sql immutable as $$
  select case p_fur
    when 'golden' then 'สีน้ำตาลทอง'
    when 'orange' then 'สีส้ม'
    when 'grey' then 'สีเทา'
    when 'black' then 'สีดำ'
    when 'white' then 'สีขาว'
    when 'brown' then 'สีน้ำตาลเข้ม'
    when 'bw' then 'ขาว-ดำ'
    else null end $$;

create or replace function private.group_of(p public.posts) returns text language sql stable as $$
  select case
    when p.species in ('dog','cat') then p.species
    when coalesce(p.species_other,'') ~* '(กระต่าย|rabbit|bunny|兔|кролик)' then 'rabbit'
    when coalesce(p.species_other,'') ~* '(นก|bird|parrot|鸟|птиц|попуга|ไก่|chicken)' then 'bird'
    else 'other' end $$;

create or replace function private.breed_th(p public.posts) returns text language sql stable as $$
  select case private.group_of(p) || ':' || coalesce(p.breed,'')
    when 'dog:mixed' then 'พันธุ์ผสม / หมาไทย'
    when 'dog:bangkaew' then 'บางแก้ว'
    when 'dog:thairidge' then 'ไทยหลังอาน'
    when 'dog:golden' then 'โกลเด้น รีทรีฟเวอร์'
    when 'dog:labrador' then 'ลาบราดอร์'
    when 'dog:shihtzu' then 'ชิสุ'
    when 'dog:pomeranian' then 'ปอมเมอเรเนียน'
    when 'dog:chihuahua' then 'ชิวาวา'
    when 'dog:poodle' then 'พุดเดิ้ล'
    when 'dog:husky' then 'ไซบีเรียน ฮัสกี้'
    when 'dog:beagle' then 'บีเกิ้ล'
    when 'dog:frenchie' then 'เฟรนช์ บูลด็อก'
    when 'dog:corgi' then 'คอร์กี้'
    when 'dog:pug' then 'ปั๊ก'
    when 'dog:jackrussell' then 'แจ็ค รัสเซลล์'
    when 'dog:dachshund' then 'ดัชชุน'
    when 'dog:shepherd' then 'เยอรมัน เชพเพิร์ด'
    when 'dog:pitbull' then 'พิทบูล'
    when 'cat:mixed' then 'แมวบ้าน / พันธุ์ผสม'
    when 'cat:siamese' then 'วิเชียรมาศ'
    when 'cat:khaomanee' then 'ขาวมณี'
    when 'cat:korat' then 'โคราช (สีสวาด)'
    when 'cat:scottish' then 'สก็อตติช โฟลด์'
    when 'cat:british' then 'บริติช ช็อตแฮร์'
    when 'cat:american' then 'อเมริกัน ช็อตแฮร์'
    when 'cat:persian' then 'เปอร์เซีย'
    when 'cat:exotic' then 'เอ็กโซติก'
    when 'cat:ragdoll' then 'แร็กดอลล์'
    when 'cat:mainecoon' then 'เมนคูน'
    when 'cat:bengal' then 'เบงกอล'
    when 'cat:munchkin' then 'มันช์กิน'
    when 'cat:sphynx' then 'สฟิงซ์'
    when 'rabbit:mixed' then 'พันธุ์ผสม / ไม่ทราบ'
    when 'rabbit:hollandlop' then 'ฮอลแลนด์ลอป'
    when 'rabbit:netherland' then 'เนเธอร์แลนด์ดวอร์ฟ'
    when 'rabbit:lionhead' then 'ไลอ้อนเฮด'
    when 'rabbit:minirex' then 'มินิเร็กซ์'
    when 'rabbit:minilop' then 'มินิลอป'
    when 'rabbit:angora' then 'แองโกร่า'
    when 'rabbit:dutch' then 'ดัตช์'
    when 'rabbit:thai' then 'กระต่ายไทย'
    when 'bird:mixed' then 'ไม่ทราบ'
    when 'bird:budgie' then 'หงส์หยก'
    when 'bird:cockatiel' then 'ค็อกคาเทล'
    when 'bird:lovebird' then 'เลิฟเบิร์ด'
    when 'bird:conure' then 'ซันคอนัวร์ / คอนัวร์'
    when 'bird:greycheek' then 'ฟอพัส / หงส์หยกแก้มเทา'
    when 'bird:africangrey' then 'แอฟริกันเกรย์'
    when 'bird:macaw' then 'มาคอว์'
    when 'bird:cockatoo' then 'กระตั้ว'
    when 'bird:mynah' then 'นกขุนทอง'
    when 'bird:dove' then 'นกเขา'
    when 'bird:pigeon' then 'นกพิราบ'
    when 'bird:chicken' then 'ไก่'
    else null end $$;

create or replace function private.kind_th(p public.posts) returns text language sql stable as $$
  select case p.species when 'dog' then 'สุนัข' when 'cat' then 'แมว'
    else coalesce(nullif(trim(p.species_other),''), 'สัตว์เลี้ยง') end $$;

create or replace function private.when_th(t timestamptz) returns text language sql stable as $$
  select extract(day from t at time zone 'Asia/Bangkok')::int || ' ' ||
    (array['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'])
      [extract(month from t at time zone 'Asia/Bangkok')::int] || ' ' ||
    to_char(t at time zone 'Asia/Bangkok', 'HH24:MI') || ' น.' $$;

-- ชื่อในหัวข้อ: "น้องข้าวมันไก่" หรือ "สุนัข" ถ้าไม่มีชื่อ
create or replace function private.pet_th(p public.posts) returns text language sql stable as $$
  select coalesce('น้อง' || nullif(trim(p.name), ''), private.kind_th(p)) $$;

create or replace function private.push_title(p public.posts) returns text language sql stable as $$
  select case p.status when 'found' then '🟢 มีคนเจอ' || private.pet_th(p)
                       else '🔴 ' || private.pet_th(p) || ' หาย' end
         || ' · แถว' || private.area_th(p.area) $$;

-- เนื้อหา: บรรทัดลักษณะ / เวลา / ค่าตอบแทน / รายละเอียด
create or replace function private.push_body(p public.posts) returns text language sql stable as $$
  select concat_ws(E'\n',
    concat_ws(' · ', private.kind_th(p), private.fur_th(p.fur), private.breed_th(p)),
    case p.status when 'found' then 'เจอเมื่อ ' else 'หายเมื่อ ' end
      || private.when_th(coalesce(p.happened_at, p.created_at)),
    case when p.status = 'lost' and nullif(trim(p.reward),'') is not null
         then 'ค่าตอบแทน ' || left(trim(p.reward), 40) end,
    nullif(left(regexp_replace(trim(coalesce(p.description,'')), '\s+', ' ', 'g'), 90), '')) $$;

create or replace function private.push_on_post() returns trigger
language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v_url text := '/p/' || new.id::text;
  v_subs jsonb;
  v_admins jsonb := (select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth))
                       from admin_push_subscriptions);
begin
  if new.hidden then
    if new.photo_check is distinct from 'ok' and new.photo_url is not null then
      perform private.send_push(v_admins,
        '🟡 รอตรวจรูป: ' || private.pet_th(new) || ' · ' || private.area_th(new.area),
        private.push_body(new) || E'\nแตะดูรูปแล้วกดแสดงหรือลบ',
        '/admin');
    end if;
    return new;
  end if;

  perform private.send_push(v_admins, 'ประกาศใหม่ · ' || private.push_title(new), private.push_body(new), v_url);
  perform private.push_on_post_body(new);
  return new;
exception when others then
  return new;
end $$;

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
  if p.status in ('lost','found') then
    perform private.send_push(v_subs, private.push_title(p), private.push_body(p), v_url);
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

notify pgrst, 'reload schema';
