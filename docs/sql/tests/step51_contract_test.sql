-- =====================================================================
-- ทดสอบ Step 51: บันทึกการยอมรับสัญญาเช่าตอนสร้างออเดอร์ · ระบบบัตรประชาชนถูกลบแล้ว
-- รันทั้งไฟล์ใน SQL Editor หลังรัน Step 51
-- ทุกอย่างอยู่ใน transaction แล้ว rollback
-- ผ่าน = เห็น NOTICE "STEP 51: ผ่านทุกกรณี" · ไม่ผ่าน = error บอกกรณีที่พัง
-- =====================================================================

begin;

do $$
declare
  v_uid     uuid;
  v_order   uuid;
  v_at      timestamptz;
  v_version text;
begin
  select p.id into v_uid from public.profiles p where p.role = 'user' order by p.created_at limit 1;
  if v_uid is null then raise exception 'ไม่มีสมาชิก role user ให้ทดสอบ'; end if;
  update public.app_settings set value = '"test-v9"'::jsonb where key = 'rental_contract_version';

  -- 1) ลูกค้าสร้างออเดอร์ของตัวเอง → บันทึกเวลาและเวอร์ชัน (ส่งค่าปลอมมาก็ถูกแทนที่)
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
  insert into public.orders (order_number, user_id, status, delivery_method, ship_name, ship_phone, has_rental,
                             rental_total, deposit_total, laundry_total, shipping_fee, grand_total,
                             contract_version, contract_accepted_at)
  values ('T51-1', v_uid, 'pending_payment', 'pickup', 'test', '0000000000', true, 0, 0, 0, 0, 0,
          'fake', '2000-01-01')
  returning id into v_order;
  select contract_accepted_at, contract_version into v_at, v_version from public.orders where id = v_order;
  if v_version is distinct from 'test-v9' then raise exception 'กรณี 1a: เวอร์ชันต้องเป็น test-v9 (ได้ %)', v_version; end if;
  if v_at is null or v_at < now() - interval '1 minute' then raise exception 'กรณี 1b: เวลายอมรับต้องเป็นตอนนี้ (ได้ %)', v_at; end if;

  -- 2) สร้างโดยไม่ใช่เจ้าของ (แอดมิน/ระบบ) → ไม่มีบันทึก
  perform set_config('request.jwt.claims', '', true);
  insert into public.orders (order_number, user_id, status, delivery_method, ship_name, ship_phone, has_rental,
                             rental_total, deposit_total, laundry_total, shipping_fee, grand_total)
  values ('T51-2', v_uid, 'pending_payment', 'pickup', 'test', '0000000000', true, 0, 0, 0, 0, 0)
  returning id into v_order;
  select contract_accepted_at, contract_version into v_at, v_version from public.orders where id = v_order;
  if v_at is not null or v_version is not null then raise exception 'กรณี 2: ไม่ใช่เจ้าของสร้างต้องเป็น null'; end if;

  -- 3) หน้า /contract อ่านเวอร์ชันได้
  if public.get_rental_contract_version() is distinct from 'test-v9' then raise exception 'กรณี 3: get_rental_contract_version ผิด'; end if;

  -- 4) ระบบบัตรถูกลบแล้ว
  if to_regclass('public.customer_id_cards') is not null then raise exception 'กรณี 4a: ตาราง customer_id_cards ยังอยู่'; end if;
  if to_regprocedure('public.submit_my_id_card(boolean)') is not null
     or to_regprocedure('public.id_cards_due_for_cleanup()') is not null then
    raise exception 'กรณี 4b: ฟังก์ชันบัตรยังอยู่';
  end if;

  raise notice 'STEP 51: ผ่านทุกกรณี';
end $$;

rollback;
