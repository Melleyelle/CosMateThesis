-- =====================================================================
-- ทดสอบ Step 50: ชื่อบัญชีรับเงินคืนต้องตรงกับชื่อสมาชิก · ชื่อสมาชิกของออเดอร์สำหรับแอดมิน
-- รันทั้งไฟล์ใน SQL Editor หลังรัน Step 50
-- ทุกอย่างอยู่ใน transaction แล้ว rollback
-- ผ่าน = เห็น NOTICE "STEP 50: ผ่านทุกกรณี" · ไม่ผ่าน = error บอกกรณีที่พัง
-- =====================================================================

begin;

do $$
declare
  v_uid   uuid;
  v_order uuid;
  v_err   text;
  v_name  text;
  v_admin jsonb;
begin
  -- 1) person_name_key
  if public.person_name_key('นางสาว  สมศรี   มีสุข') <> 'สมศรีมีสุข' then raise exception 'กรณี 1a: ตัดคำนำหน้า/ช่องว่างไม่ถูก'; end if;
  if public.person_name_key('น.ส. สมศรี มีสุข') <> 'สมศรีมีสุข' then raise exception 'กรณี 1b: ตัด น.ส. ไม่ถูก'; end if;
  if public.person_name_key('Mr. John Smith') <> 'johnsmith' then raise exception 'กรณี 1c: ตัด Mr. ไม่ถูก'; end if;
  if public.person_name_key('นางนวล ใจดี') <> 'นางนวลใจดี' then raise exception 'กรณี 1d: ชื่อที่ขึ้นต้นด้วย "นาง" ต้องไม่ถูกตัด'; end if;

  -- เตรียมสมาชิก + ออเดอร์รอชำระ (ข้าม trigger ล็อกชื่อของ Step 48 ในทรานแซกชันนี้)
  perform set_config('cosmate.trusted_profile_write', 'on', true);
  select p.id into v_uid from public.profiles p where p.role = 'user' order by p.created_at limit 1;
  if v_uid is null then raise exception 'ไม่มีสมาชิก role user ให้ทดสอบ'; end if;
  update public.profiles set first_name = 'สมศรี', last_name = 'มีสุข' where id = v_uid;

  insert into public.orders (order_number, user_id, status, delivery_method, ship_name, ship_phone, has_rental,
                             rental_total, deposit_total, laundry_total, shipping_fee, grand_total)
  values ('T50-1', v_uid, 'pending_payment', 'pickup', 'test', '0000000000', true, 0, 0, 0, 0, 0)
  returning id into v_order;

  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);

  -- 2) ชื่อตรง (มีคำนำหน้า/ช่องว่างต่างกันได้) → บันทึกได้
  perform public.set_order_refund_account(v_order, 'นางสาว สมศรี  มีสุข', 'กสิกรไทย', '123-4-56789-0');
  select refund_account_name into v_name from public.orders where id = v_order;
  if v_name is distinct from 'นางสาว สมศรี  มีสุข' then raise exception 'กรณี 2: ชื่อตรงต้องบันทึกได้ (ได้ %)', v_name; end if;

  -- 3) ชื่อไม่ตรง (เช่นบัญชีผู้ปกครอง) → REFUND_NAME_MISMATCH
  v_err := null;
  begin
    perform public.set_order_refund_account(v_order, 'สมชาย มีสุข', 'กสิกรไทย', '1234567890');
  exception when others then v_err := sqlerrm;
  end;
  if coalesce(v_err, '') not like '%REFUND_NAME_MISMATCH%' then
    raise exception 'กรณี 3: ชื่อไม่ตรงต้องได้ REFUND_NAME_MISMATCH (ได้ %)', v_err;
  end if;

  -- 4) ของเดิมยังทำงาน: เลขบัญชีสั้นเกิน → INVALID_REFUND_ACCOUNT
  v_err := null;
  begin
    perform public.set_order_refund_account(v_order, 'สมศรี มีสุข', 'กสิกรไทย', '123');
  exception when others then v_err := sqlerrm;
  end;
  if coalesce(v_err, '') not like '%INVALID_REFUND_ACCOUNT%' then
    raise exception 'กรณี 4: เลขบัญชีผิดต้องได้ INVALID_REFUND_ACCOUNT (ได้ %)', v_err;
  end if;

  -- 5) โปรไฟล์ไม่มีชื่อ → NAME_REQUIRED
  update public.profiles set first_name = null, last_name = null where id = v_uid;
  v_err := null;
  begin
    perform public.set_order_refund_account(v_order, 'สมศรี มีสุข', 'กสิกรไทย', '1234567890');
  exception when others then v_err := sqlerrm;
  end;
  if coalesce(v_err, '') not like '%NAME_REQUIRED%' then
    raise exception 'กรณี 5: ไม่มีชื่อสมาชิกต้องได้ NAME_REQUIRED (ได้ %)', v_err;
  end if;
  update public.profiles set first_name = 'สมศรี', last_name = 'มีสุข' where id = v_uid;

  -- 6) ลูกค้าเรียกฟังก์ชันแอดมินไม่ได้
  v_err := null;
  begin
    perform public.admin_order_renter(v_order);
  exception when others then v_err := sqlerrm;
  end;
  if coalesce(v_err, '') not like '%NOT_ADMIN%' then
    raise exception 'กรณี 6: ลูกค้าเรียก admin_order_renter ต้องได้ NOT_ADMIN (ได้ %)', v_err;
  end if;

  -- 7) แอดมินเห็นชื่อสมาชิกของออเดอร์
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.profiles where role = 'admin' order by created_at limit 1),
                      'role', 'authenticated')::text, true);
  if public.is_admin() then
    v_admin := public.admin_order_renter(v_order);
    if v_admin ->> 'first_name' is distinct from 'สมศรี' or v_admin ->> 'last_name' is distinct from 'มีสุข' then
      raise exception 'กรณี 7: แอดมินต้องเห็นชื่อสมาชิก (ได้ %)', v_admin;
    end if;
  else
    raise notice 'ข้ามกรณี 7: ไม่มีบัญชี role admin ในฐานข้อมูล';
  end if;

  perform set_config('request.jwt.claims', '', true);
  raise notice 'STEP 50: ผ่านทุกกรณี';
end $$;

rollback;
