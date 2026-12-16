-- =====================================================================
-- ทดสอบ Step 53: ส่งด่วนไรเดอร์ (เก็บค่าส่งปลายทาง)
-- รันทั้งไฟล์ใน SQL Editor หลังรัน Step 53 · ทุกอย่างอยู่ใน transaction แล้ว rollback ข้อมูลจริงไม่เปลี่ยน
-- ผ่าน = เห็น NOTICE "STEP 53: ผ่านทุกกรณี" · ไม่ผ่าน = error บอกกรณีที่พัง
-- รัน step49_create_booking_test.sql ซ้ำด้วย (create_booking ถูกแทนที่)
--
-- ใช้ข้อมูลจริง: ไซส์ที่มีชุดจริงพร้อมเช่า + สมาชิก role user 1 คน (+ role admin ถ้ามี สำหรับกรณีส่ง/รับคืน)
-- =====================================================================

begin;

-- จองแล้วอ่านผล แล้วย้อนการจองทิ้ง · คืน {ok, fee, grand, sum, carrier, method, lower} หรือ {ok:false, error}
create function pg_temp.t53_try(p_items jsonb, p_delivery text, p_province text default 'กรุงเทพมหานคร')
returns jsonb
language plpgsql
as $$
declare
  v_res jsonb;
  v_out jsonb;
begin
  begin
    v_res := public.create_booking(
      p_items, 'ทดสอบ ระบบ', '0812345678', '1 ถนนทดสอบ', 'ตำบลทดสอบ', 'อำเภอทดสอบ',
      p_province, '10000', 'T53', p_delivery, null);
    select jsonb_build_object(
             'ok', true, 'fee', o.shipping_fee, 'grand', o.grand_total,
             'sum', o.rental_total + o.deposit_total + o.laundry_total,
             'carrier', o.ship_carrier, 'method', o.delivery_method,
             'lower', (select min(lower(oi.blocked_during)) from public.order_items oi where oi.order_id = o.id),
             'start', (select min(oi.start_date) from public.order_items oi where oi.order_id = o.id))
      into v_out
    from public.orders o where o.id = (v_res ->> 'order_id')::uuid;
    raise exception 'T53_UNDO';
  exception when others then
    if sqlerrm = 'T53_UNDO' then return v_out; end if;
    return jsonb_build_object('ok', false, 'error', sqlerrm);
  end;
end $$;

create function pg_temp.t53_line(p_variant uuid, p_date date)
returns jsonb
language sql
as $$ select jsonb_build_object('variant_id', p_variant, 'start_date', p_date, 'rental_days', 1); $$;

create function pg_temp.t53_set(p_key text, p_value jsonb)
returns void
language sql
as $$
  insert into public.app_settings (key, value) values (p_key, p_value)
  on conflict (key) do update set value = excluded.value;
$$;

do $$
declare
  v_uid    uuid;
  v_admin  uuid;
  v_var    uuid;
  v_date   date;
  v_today  date := (now() at time zone 'Asia/Bangkok')::date;
  v_r      jsonb;
  v_order  uuid;
  v_order2 uuid;
  v_status text;
  v_err    text;
  v_res    jsonb;
begin
  -- ---------- เตรียมข้อมูล ----------
  perform set_config('cosmate.trusted_profile_write', 'on', true);
  select p.id into v_uid from public.profiles p where p.role = 'user' order by p.created_at limit 1;
  if v_uid is null then raise exception 'ไม่มีสมาชิก role user ให้ทดสอบ'; end if;
  update public.profiles
     set status = 'active', trust_level = 'regular', first_name = 'ทดสอบ', last_name = 'ระบบ'
   where id = v_uid;
  update public.app_settings set value = '1000'::jsonb where key = 'max_pending_orders_per_user';

  perform pg_temp.t53_set('rider_enabled', 'true');
  perform pg_temp.t53_set('rider_provinces', '["กรุงเทพ", "กทม", "bangkok", "นนทบุรี", "ปทุมธานี"]');
  perform pg_temp.t53_set('rider_buffer_days_before', '0');
  perform pg_temp.t53_set('pickup_lead_days', '0');
  perform pg_temp.t53_set('pickup_cutoff_hour', '24');  -- ไม่มีวันเลยเวลาตัดรอบ

  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);

  -- ---------- 1) พื้นที่ ----------
  if not (public.rider_area_ok('กรุงเทพมหานคร') and public.rider_area_ok('กรุงเทพฯ')
          and public.rider_area_ok('กทม.') and public.rider_area_ok('Bangkok')
          and public.rider_area_ok('จ.นนทบุรี') and public.rider_area_ok('จังหวัด ปทุมธานี')) then
    raise exception 'กรณี 1a: จังหวัดในพื้นที่ต้องผ่าน';
  end if;
  if public.rider_area_ok('ชลบุรี') or public.rider_area_ok('จันทบุรี') or public.rider_area_ok('')
     or public.rider_area_ok(null) or public.rider_area_ok('สมุทรปราการ') then
    raise exception 'กรณี 1b: จังหวัดนอกพื้นที่ต้องไม่ผ่าน';
  end if;

  -- ---------- 2) วันใส่เร็วสุด ----------
  if public.earliest_start_date('rider') <> v_today then
    raise exception 'กรณี 2a: วันกัน 0 + ก่อนตัดรอบ ต้องใส่วันนี้ได้ (ได้ %)', public.earliest_start_date('rider');
  end if;
  perform pg_temp.t53_set('pickup_cutoff_hour', '0');  -- เลยเวลาตัดรอบเสมอ
  if public.earliest_start_date('rider') <> v_today + 1 then
    raise exception 'กรณี 2b: เลยเวลาตัดรอบต้องเป็นพรุ่งนี้ (ได้ %)', public.earliest_start_date('rider');
  end if;
  perform pg_temp.t53_set('rider_buffer_days_before', '2');
  if public.earliest_start_date('rider') <> v_today + 2 or public.delivery_buffer_before('rider') <> 2 then
    raise exception 'กรณี 2c: วันกัน 2 ต้องเป็นวันนี้ + 2';
  end if;
  perform pg_temp.t53_set('rider_buffer_days_before', '0');
  perform pg_temp.t53_set('pickup_cutoff_hour', '24');
  if (public.get_rider_settings() ->> 'enabled')::boolean is not true
     or (public.get_rider_settings() ->> 'fee_min') is null then
    raise exception 'กรณี 2d: get_rider_settings ผิด (%)', public.get_rider_settings();
  end if;

  -- ---------- หาไซส์ที่ว่างวันนี้แบบไรเดอร์ ----------
  select pv.id into v_var
  from public.product_variants pv
  join public.products p on p.id = pv.product_id
  where p.status = 'active' and coalesce(p.size_system, '') <> 'shoes'
    and exists (select 1 from public.product_items pi where pi.variant_id = pv.id and pi.condition_status = 'available')
    and not exists (select 1 from public.get_unavailable_start_dates(pv.id, 0, 1, 'rider') d where d = v_today)
    and public.quote_lines(jsonb_build_array(pg_temp.t53_line(pv.id, v_today)), 'rider') -> 0 <> 'null'::jsonb
  limit 1;

  if v_var is null then
    raise notice 'ข้ามกรณี 3–6: ไม่มีไซส์ที่ว่างวันนี้';
  else
    v_date := v_today;

    -- 3) ในพื้นที่ · ใส่วันนี้ · ค่าส่ง 0 · ไม่มีขนส่ง · ช่วงล็อกเริ่มวันใส่
    v_r := pg_temp.t53_try(jsonb_build_array(pg_temp.t53_line(v_var, v_date)), 'rider');
    if not coalesce((v_r ->> 'ok')::boolean, false) then raise exception 'กรณี 3a: จองไรเดอร์วันนี้ไม่ได้ (%)', v_r ->> 'error'; end if;
    if (v_r ->> 'fee')::numeric <> 0 or (v_r ->> 'grand')::numeric <> (v_r ->> 'sum')::numeric then
      raise exception 'กรณี 3b: ค่าส่งต้องเป็น 0 และไม่อยู่ในยอดรวม (%)', v_r;
    end if;
    if v_r ->> 'carrier' is not null or v_r ->> 'method' <> 'rider' then raise exception 'กรณี 3c: (%)', v_r; end if;
    if (v_r ->> 'lower')::date <> v_date then raise exception 'กรณี 3d: ช่วงล็อกต้องเริ่มวันใส่ (%)', v_r; end if;

    -- 3e จัดส่งปกติวันนี้ = กระชั้นเกิน (ถ้าร้านตั้งวันล่วงหน้าไว้)
    if public.earliest_start_date('ship') > v_today then
      v_r := pg_temp.t53_try(jsonb_build_array(pg_temp.t53_line(v_var, v_date)), 'ship');
      if coalesce(v_r ->> 'error', '') not like '%START_DATE_TOO_SOON%' then raise exception 'กรณี 3e: (%)', v_r; end if;
    end if;

    -- 4) นอกพื้นที่
    v_r := pg_temp.t53_try(jsonb_build_array(pg_temp.t53_line(v_var, v_date)), 'rider', 'ชลบุรี');
    if coalesce(v_r ->> 'error', '') not like '%RIDER_OUT_OF_AREA%' then raise exception 'กรณี 4: (%)', v_r; end if;

    -- 5) ร้านปิดไรเดอร์
    perform pg_temp.t53_set('rider_enabled', 'false');
    v_r := pg_temp.t53_try(jsonb_build_array(pg_temp.t53_line(v_var, v_date)), 'rider');
    if coalesce(v_r ->> 'error', '') not like '%RIDER_DISABLED%' then raise exception 'กรณี 5: (%)', v_r; end if;
    perform pg_temp.t53_set('rider_enabled', 'true');

    -- 6) จังหวัดเรียกแบบอื่น
    v_r := pg_temp.t53_try(jsonb_build_array(pg_temp.t53_line(v_var, v_date)), 'rider', 'จ.นนทบุรี');
    if not coalesce((v_r ->> 'ok')::boolean, false) then raise exception 'กรณี 6: (%)', v_r ->> 'error'; end if;
  end if;

  -- 7) ไม่มีที่อยู่ · ซื้ออย่างเดียวนอกพื้นที่ (create_order)
  begin
    perform public.create_booking('[]'::jsonb, 'ทดสอบ', '0812345678', null, null, null, null, null, null, 'rider', null);
    raise exception 'กรณี 7a: ต้อง error';
  exception when others then
    if sqlerrm not like '%INVALID_ADDRESS%' and sqlerrm not like '%INVALID_ITEMS%' then raise exception 'กรณี 7a: (%)', sqlerrm; end if;
  end;
  begin
    perform public.create_order('[]'::jsonb, '[{"x":1}]'::jsonb, 'ทดสอบ', '0812345678', '1 ถนน', null, null,
                                'ชลบุรี', '20000', null, 'rider', null);
    raise exception 'กรณี 7b: ต้อง error';
  exception when others then
    if sqlerrm not like '%RIDER_OUT_OF_AREA%' then raise exception 'กรณี 7b: create_order นอกพื้นที่ (%)', sqlerrm; end if;
  end;

  -- ---------- 8) ส่งของและคืนของ (ต้องมีบัญชีแอดมิน) ----------
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null or v_var is null then
    raise notice 'ข้ามกรณี 8: ไม่มีบัญชี role admin หรือไม่มีไซส์ว่าง';
  else
    -- สร้างออเดอร์ไรเดอร์จริง 2 ออเดอร์ (rollback ตอนจบ)
    v_order := (public.create_booking(jsonb_build_array(pg_temp.t53_line(v_var, v_date)),
                  'ทดสอบ ระบบ', '0812345678', '1 ถนนทดสอบ', null, null, 'กรุงเทพมหานคร', '10330', 'T53', 'rider', null) ->> 'order_id')::uuid;
    update public.orders set status = 'paid' where id = v_order;

    perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

    -- 8a ไม่มีรูป = EVIDENCE_REQUIRED
    begin
      perform public.admin_ship_rider(v_order, 'Grab', null, '[{"checked":true}]', '{}');
      raise exception 'กรณี 8a: ต้อง error';
    exception when others then
      if sqlerrm not like '%EVIDENCE_REQUIRED%' then raise exception 'กรณี 8a: (%)', sqlerrm; end if;
    end;
    -- 8b เช็กลิสต์ไม่ครบ
    begin
      perform public.admin_ship_rider(v_order, 'Grab', null, '[{"checked":false}]', array[v_order::text || '/p.jpg']);
      raise exception 'กรณี 8b: ต้อง error';
    exception when others then
      if sqlerrm not like '%CHECKLIST_INCOMPLETE%' then raise exception 'กรณี 8b: (%)', sqlerrm; end if;
    end;
    -- 8c ส่งได้โดยไม่มีเลขพัสดุและไม่กรอกลิงก์
    perform public.admin_ship_rider(v_order, null, null, '[{"checked":true}]', array[v_order::text || '/p.jpg']);
    select status into v_status from public.orders where id = v_order;
    if v_status <> 'shipped' then raise exception 'กรณี 8c: ต้องเป็น shipped (ได้ %)', v_status; end if;

    -- 8d ลูกค้าคืนแบบไรเดอร์
    update public.orders set status = 'active', received_at = now() where id = v_order;
    perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
    begin
      perform public.submit_rider_return(v_order, 'ab');
      raise exception 'กรณี 8d: ต้อง error';
    exception when others then
      if sqlerrm not like '%INVALID_RIDER_REF%' then raise exception 'กรณี 8d: (%)', sqlerrm; end if;
    end;
    -- 8e ที่อยู่นอกพื้นที่คืนแบบไรเดอร์ไม่ได้
    update public.orders set ship_province = 'ชลบุรี' where id = v_order;
    begin
      perform public.submit_rider_return(v_order, 'https://example.com/track/1');
      raise exception 'กรณี 8e: ต้อง error';
    exception when others then
      if sqlerrm not like '%RIDER_RETURN_OUT_OF_AREA%' then raise exception 'กรณี 8e: (%)', sqlerrm; end if;
    end;
    update public.orders set ship_province = 'กรุงเทพมหานคร' where id = v_order;
    -- 8f ร้านปิดไรเดอร์แล้ว ออเดอร์เดิมยังคืนแบบไรเดอร์ได้
    perform pg_temp.t53_set('rider_enabled', 'false');
    perform public.submit_rider_return(v_order, 'https://example.com/track/1');
    perform pg_temp.t53_set('rider_enabled', 'true');
    select status into v_status from public.orders where id = v_order;
    if v_status <> 'returned'
       or (select return_submitted_at is null or return_carrier <> 'rider' from public.orders where id = v_order) then
      raise exception 'กรณี 8f: ต้องเป็น returned + มีเวลายืนยัน (ได้ %)', v_status;
    end if;

    -- 8g ร้านรับคืน
    perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    v_res := public.admin_receive_and_inspect(v_order, array[v_order::text || '/r.jpg'], '[]', '[]', false, 'minor', null, 'rider');
    if (select status::text from public.orders where id = v_order) <> 'completed'
       or (select return_method from public.orders where id = v_order) <> 'rider' then
      raise exception 'กรณี 8g: รับคืนไม่สำเร็จ (%)', v_res;
    end if;

    -- 8h ออเดอร์ที่สอง: หาวันที่ว่างแบบไรเดอร์
    perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
    select v_today + g into v_date
      from generate_series(3, 90) g
     where not exists (select 1 from public.get_unavailable_start_dates(v_var, 120, 1, 'rider') d where d = v_today + g)
     order by g limit 1;
    if v_date is null then raise exception 'กรณี 8h: หาวันว่างที่สองไม่เจอ'; end if;
    v_order2 := (public.create_booking(jsonb_build_array(pg_temp.t53_line(v_var, v_date)),
                   'ทดสอบ ระบบ', '0812345678', '1 ถนนทดสอบ', null, null, 'กรุงเทพมหานคร', '10330', 'T53', 'rider', null) ->> 'order_id')::uuid;
    update public.orders set status = 'paid' where id = v_order2;

    -- 8i ลูกค้าเรียก admin_ship_rider = NOT_ADMIN
    begin
      perform public.admin_ship_rider(v_order2, null, null, '[]', array[v_order2::text || '/p.jpg']);
      raise exception 'กรณี 8i: ต้อง error';
    exception when others then
      if sqlerrm not like '%NOT_ADMIN%' then raise exception 'กรณี 8i: (%)', sqlerrm; end if;
    end;

    perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    -- 8j ออเดอร์จัดส่งปกติ: admin_ship_rider ไม่รับ · เปลี่ยนเป็น shipped ยังบังคับเลขพัสดุ
    update public.orders set delivery_method = 'ship', ship_carrier = 'ems' where id = v_order2;
    begin
      perform public.admin_ship_rider(v_order2, null, null, '[]', array[v_order2::text || '/p.jpg']);
      raise exception 'กรณี 8j: ต้อง error';
    exception when others then
      if sqlerrm not like '%INVALID_TRANSITION%' then raise exception 'กรณี 8j: (%)', sqlerrm; end if;
    end;
    begin
      update public.orders set status = 'shipped' where id = v_order2;
      raise exception 'กรณี 8j: ต้อง error';
    exception when others then
      if sqlerrm not like '%SHIP_TRACKING_REQUIRED%' then raise exception 'กรณี 8j: (%)', sqlerrm; end if;
    end;
    update public.orders set delivery_method = 'rider', ship_carrier = null where id = v_order2;

    -- 8k บันทึกแอป/ลิงก์ · ไรเดอร์มาส่งโดยลูกค้าไม่ได้กดยืนยัน (active) = รับคืนได้ นับวันคืนช้าถึงตอนนี้
    perform public.admin_ship_rider(v_order2, 'Lalamove', 'https://example.com/x', '[]', array[v_order2::text || '/p.jpg']);
    if (select rider_app || '|' || rider_ref from public.orders where id = v_order2) <> 'Lalamove|https://example.com/x' then
      raise exception 'กรณี 8k: ไม่ได้บันทึกแอป/ลิงก์';
    end if;
    update public.orders set status = 'active', received_at = now() where id = v_order2;
    v_res := public.admin_receive_and_inspect(v_order2, array[v_order2::text || '/r.jpg'], '[]', '[]', false, 'minor', null, 'rider');
    if (v_res ->> 'late_days')::int <> 0
       or (select status::text from public.orders where id = v_order2) <> 'completed' then
      raise exception 'กรณี 8k: (%)', v_res;
    end if;
  end if;

  raise notice 'STEP 53: ผ่านทุกกรณี';
end $$;

rollback;
