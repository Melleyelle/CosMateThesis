-- =====================================================================
-- ทดสอบ Step 48: สถานะลูกค้า new / regular · ชุดหาย → ระงับ · ล็อกชื่อ
-- รันทั้งไฟล์ใน SQL Editor หลังรัน Step 48a และ 48
-- ทุกอย่างอยู่ใน transaction แล้ว rollback · ออเดอร์ทดสอบใช้ created_at ในอนาคต จึงเป็น "ออเดอร์ล่าสุด" เสมอ
-- ผ่าน = เห็น NOTICE "STEP 48: ผ่านทุกกรณี" · ไม่ผ่าน = error บอกกรณีที่พัง
-- =====================================================================

begin;

do $$
declare
  v_uid    uuid;
  v_order  uuid;
  v_n      int := 0;
  v_status text;
  v_logs   int;
  v_err    text;
begin
  select p.id into v_uid
  from public.profiles p
  where p.role = 'user' and p.trust_level::text not in ('blacklisted', 'watchlist')
  order by p.created_at
  limit 1;
  if v_uid is null then raise exception 'ไม่มีสมาชิก role user ให้ทดสอบ'; end if;

  update public.profiles set status = 'active' where id = v_uid;

  -- 0) ต้องเช่าสะอาดครบ N ออเดอร์: ตั้ง N สูงมาก → new
  update public.app_settings set value = '1000'::jsonb where key = 'customer_regular_clean_streak';
  if public.refresh_customer_status(v_uid) <> 'new' then raise exception 'กรณี 0: ยังไม่ครบ N ออเดอร์ต้องเป็น new'; end if;
  update public.app_settings set value = '1'::jsonb where key = 'customer_regular_clean_streak';

  -- 1) ล่าสุดคืนสะอาด → regular
  v_n := v_n + 1;
  insert into public.orders (order_number, user_id, status, delivery_method, ship_name, ship_phone, has_rental,
                             rental_total, deposit_total, laundry_total, shipping_fee, grand_total, created_at)
  values ('T48-' || v_n, v_uid, 'completed', 'pickup', 'test', '0000000000', true, 0, 0, 0, 0, 0, now() + v_n * interval '1 day')
  returning id into v_order;
  if public.refresh_customer_status(v_uid) <> 'regular' then raise exception 'กรณี 1: คืนสะอาดต้องเป็น regular'; end if;

  -- 2) ล่าสุดคืนช้า 50 บาท → new
  v_n := v_n + 1;
  insert into public.orders (order_number, user_id, status, delivery_method, ship_name, ship_phone, has_rental,
                             rental_total, deposit_total, laundry_total, shipping_fee, grand_total, created_at)
  values ('T48-' || v_n, v_uid, 'completed', 'pickup', 'test', '0000000000', true, 0, 0, 0, 0, 0, now() + v_n * interval '1 day')
  returning id into v_order;
  insert into public.order_deductions (order_id, type, amount, note) values (v_order, 'late_return', 50, 'test');
  if public.refresh_customer_status(v_uid) <> 'new' then raise exception 'กรณี 2: คืนช้าต้องกลับเป็น new'; end if;

  -- 3) ล่าสุดคืนช้าแต่ยกเว้น (ยอด 0) → regular
  v_n := v_n + 1;
  insert into public.orders (order_number, user_id, status, delivery_method, ship_name, ship_phone, has_rental,
                             rental_total, deposit_total, laundry_total, shipping_fee, grand_total, created_at)
  values ('T48-' || v_n, v_uid, 'completed', 'pickup', 'test', '0000000000', true, 0, 0, 0, 0, 0, now() + v_n * interval '1 day')
  returning id into v_order;
  insert into public.order_deductions (order_id, type, amount, note) values (v_order, 'late_return', 0, 'test');
  if public.refresh_customer_status(v_uid) <> 'regular' then raise exception 'กรณี 3: ยอดหัก 0 ต้องไม่นับ'; end if;

  -- 4) ซักพิเศษ → ยังเป็น regular (หักมัดจำแต่ไม่เสียสถานะ) · ชำรุด / ของไม่ครบ → new
  v_n := v_n + 1;
  insert into public.orders (order_number, user_id, status, delivery_method, ship_name, ship_phone, has_rental,
                             rental_total, deposit_total, laundry_total, shipping_fee, grand_total, created_at)
  values ('T48-' || v_n, v_uid, 'completed', 'pickup', 'test', '0000000000', true, 0, 0, 0, 0, 0, now() + v_n * interval '1 day')
  returning id into v_order;
  insert into public.order_deductions (order_id, type, amount, note) values (v_order, 'special_cleaning', 80, 'test');
  if public.refresh_customer_status(v_uid) <> 'regular' then raise exception 'กรณี 4a: ซักพิเศษต้องไม่นับ'; end if;
  update public.order_deductions set type = 'damage' where order_id = v_order;
  if public.refresh_customer_status(v_uid) <> 'new' then raise exception 'กรณี 4b: ชำรุดต้องนับ'; end if;
  update public.order_deductions set type = 'missing_part' where order_id = v_order;
  if public.refresh_customer_status(v_uid) <> 'new' then raise exception 'กรณี 4c: ของไม่ครบต้องนับ'; end if;

  -- 5) ออเดอร์ซื้ออย่างเดียวที่ใหม่กว่าไม่นับ → ยัง new (ดูออเดอร์เช่าล่าสุด = กรณี 4)
  v_n := v_n + 1;
  insert into public.orders (order_number, user_id, status, delivery_method, ship_name, ship_phone, has_rental,
                             rental_total, deposit_total, laundry_total, shipping_fee, grand_total, created_at)
  values ('T48-' || v_n, v_uid, 'completed', 'pickup', 'test', '0000000000', false, 0, 0, 0, 0, 0, now() + v_n * interval '1 day');
  if public.refresh_customer_status(v_uid) <> 'new' then raise exception 'กรณี 5: ออเดอร์ซื้ออย่างเดียวต้องไม่นับ'; end if;

  -- 6) เช่าคืนสะอาดอีก 1 ครั้ง → regular · ถ้า N = 2 (ล่าสุดสะอาด แต่ก่อนหน้าไม่สะอาด) → new
  v_n := v_n + 1;
  insert into public.orders (order_number, user_id, status, delivery_method, ship_name, ship_phone, has_rental,
                             rental_total, deposit_total, laundry_total, shipping_fee, grand_total, created_at)
  values ('T48-' || v_n, v_uid, 'completed', 'pickup', 'test', '0000000000', true, 0, 0, 0, 0, 0, now() + v_n * interval '1 day');
  if public.refresh_customer_status(v_uid) <> 'regular' then raise exception 'กรณี 6a: คืนสะอาดอีกครั้งต้องเป็น regular'; end if;
  update public.app_settings set value = '2'::jsonb where key = 'customer_regular_clean_streak';
  if public.refresh_customer_status(v_uid) <> 'new' then raise exception 'กรณี 6b: N = 2 ต้องดู 2 ออเดอร์ล่าสุด'; end if;
  update public.app_settings set value = '1'::jsonb where key = 'customer_regular_clean_streak';
  perform public.refresh_customer_status(v_uid);

  -- 7) blacklisted / watchlist ระบบไม่แตะ
  update public.profiles set trust_level = 'watchlist' where id = v_uid;
  perform public.refresh_customer_status(v_uid);
  if (select trust_level::text from public.profiles where id = v_uid) <> 'watchlist' then raise exception 'กรณี 7a: ห้ามแตะ watchlist'; end if;
  update public.profiles set trust_level = 'blacklisted' where id = v_uid;
  perform public.refresh_customer_status(v_uid);
  if (select trust_level::text from public.profiles where id = v_uid) <> 'blacklisted' then raise exception 'กรณี 7b: ห้ามแตะ blacklisted'; end if;
  update public.profiles set trust_level = 'new' where id = v_uid;

  -- 8) trigger: inspecting → completed (สะอาด) → regular อัตโนมัติ
  v_n := v_n + 1;
  insert into public.orders (order_number, user_id, status, delivery_method, ship_name, ship_phone, has_rental,
                             rental_total, deposit_total, laundry_total, shipping_fee, grand_total, created_at)
  values ('T48-' || v_n, v_uid, 'inspecting', 'pickup', 'test', '0000000000', true, 0, 0, 0, 0, 0, now() + v_n * interval '1 day')
  returning id into v_order;
  update public.orders set status = 'completed' where id = v_order;
  if (select trust_level::text from public.profiles where id = v_uid) <> 'regular' then raise exception 'กรณี 8: trigger ต้องตั้ง regular'; end if;

  -- 9) trigger: ชุดหาย → new + ระงับบัญชี + บันทึกประวัติโดยระบบ
  select count(*) into v_logs from public.member_access_log where user_id = v_uid;
  v_n := v_n + 1;
  insert into public.orders (order_number, user_id, status, delivery_method, ship_name, ship_phone, has_rental,
                             rental_total, deposit_total, laundry_total, shipping_fee, grand_total, created_at)
  values ('T48-' || v_n, v_uid, 'inspecting', 'pickup', 'test', '0000000000', true, 0, 0, 0, 0, 0, now() + v_n * interval '1 day')
  returning id into v_order;
  insert into public.order_deductions (order_id, type, amount, note) values (v_order, 'lost', 500, 'test');
  update public.orders set status = 'completed' where id = v_order;
  select trust_level::text || '/' || status::text into v_status from public.profiles where id = v_uid;
  if v_status <> 'new/suspended' then raise exception 'กรณี 9a: ชุดหายต้องเป็น new/suspended (ได้ %)', v_status; end if;
  if (select count(*) from public.member_access_log where user_id = v_uid and admin_id is null and action = 'suspend') = 0
     or (select count(*) from public.member_access_log where user_id = v_uid) <> v_logs + 1 then
    raise exception 'กรณี 9b: ต้องมีประวัติระงับโดยระบบ 1 รายการ';
  end if;
  if (select trust_level::text from public.profiles where id = v_uid) = 'blacklisted' then
    raise exception 'กรณี 9c: ห้ามแบล็กลิสต์อัตโนมัติ';
  end if;

  -- 10) ลูกค้าแก้ trust_level เองไม่ได้ · แก้ชื่อหลังมีออเดอร์ที่จ่ายแล้วไม่ได้
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
  update public.profiles set trust_level = 'regular', status = 'active' where id = v_uid;
  select trust_level::text || '/' || status::text into v_status from public.profiles where id = v_uid;
  if v_status <> 'new/suspended' then raise exception 'กรณี 10a: ลูกค้าแก้สถานะเองได้ (ได้ %)', v_status; end if;
  begin
    update public.profiles set first_name = coalesce(first_name, '') || 'x' where id = v_uid;
    v_err := 'ไม่มี error';
  exception when others then
    v_err := sqlerrm;
  end;
  if v_err not like '%NAME_LOCKED%' then raise exception 'กรณี 10b: แก้ชื่อหลังจ่ายเงินต้องได้ NAME_LOCKED (ได้ %)', v_err; end if;
  -- แก้เบอร์โทรอย่างเดียวยังได้
  update public.profiles set phone = phone where id = v_uid;
  perform set_config('request.jwt.claims', '', true);

  raise notice 'STEP 48: ผ่านทุกกรณี';
end $$;

rollback;
