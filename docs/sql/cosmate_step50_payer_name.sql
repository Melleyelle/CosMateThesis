-- =====================================================================
-- CosMate Step 50: ชื่อผู้โอน / ชื่อบัญชีรับเงินคืน ต้องเป็นชื่อสมาชิก
-- ---------------------------------------------------------------------
-- ขอบเขต (เจ้าของร้านปรับ 16 ธ.ค. 2569 · แทนแผนยืนยันตัวตนเดิมทั้งหมด):
--   · ชื่อผู้โอนในสลิป: แสดงให้แอดมินเห็นคู่กับชื่อสมาชิกเท่านั้น
--       ไม่เปลี่ยนสถานะออเดอร์ ไม่ส่งเข้า manual_review ไม่ยกเลิก/คืนเงินอัตโนมัติ
--       ไม่เพิ่มคอลัมน์ผลเทียบใน orders — หน้าแอดมินคำนวณจาก slip_verify_result ตอนแสดงผล
--       (route ตรวจสลิปเก็บชื่อผู้โอนไว้ที่ slip_verify_result.sender_name · ไม่ต้องแก้ confirm_payment)
--   · บัญชีรับเงินคืน: ชื่อบัญชีต้องตรงกับชื่อ-นามสกุลสมาชิก
--       หน้า checkout ล็อกช่องชื่อ + set_order_refund_account ตรวจซ้ำที่นี่ → REFUND_NAME_MISMATCH
--
-- รันหลัง Step 49 · รันซ้ำได้
-- =====================================================================


-- 1) ชื่อแบบเทียบได้: ตัวเล็ก ไม่มีจุด/ดอกจัน ตัดคำนำหน้า (ที่ตามด้วยช่องว่าง) แล้วตัดช่องว่างทั้งหมด ---------
--    "นางสาว สมศรี  มีสุข" = "สมศรี มีสุข" = "สมศรีมีสุข"

create or replace function public.person_name_key(p_name text)
returns text
language sql
immutable
set search_path to ''
as $$
  select regexp_replace(
           regexp_replace(
             btrim(regexp_replace(lower(regexp_replace(coalesce(p_name, ''), '[.*]', '', 'g')), '\s+', ' ', 'g')),
             '^(เด็กชาย|เด็กหญิง|นางสาว|ดช|ดญ|นส|นาย|นาง|miss|mrs|mr|ms) ', ''),
           '\s', '', 'g');
$$;


-- 2) บันทึกบัญชีรับเงินคืน + ชื่อต้องตรงกับสมาชิก -----------------------------------------
--    คัดลอกจากนิยามที่รันจริง ส่วนที่เพิ่มมีป้าย "Step 50"

create or replace function public.set_order_refund_account(
  p_order_id uuid, p_account_name text, p_bank text, p_account_number text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid    uuid := auth.uid();
  v_status public.order_status_t;
  v_number text := regexp_replace(coalesce(p_account_number, ''), '[^0-9]', '', 'g');
  v_member text;  -- Step 50
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select status into v_status
  from public.orders
  where id = p_order_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;

  if v_status in ('completed', 'cancelled', 'expired') then
    raise exception 'INVALID_TRANSITION';
  end if;

  if length(trim(coalesce(p_account_name, ''))) = 0
     or length(trim(coalesce(p_bank, ''))) = 0
     or length(v_number) not between 10 and 15 then
    raise exception 'INVALID_REFUND_ACCOUNT';
  end if;

  -- Step 50: คืนเงินเข้าบัญชีชื่อเดียวกับผู้เช่าเท่านั้น
  select trim(coalesce(first_name, '')) || ' ' || trim(coalesce(last_name, ''))
    into v_member
  from public.profiles where id = v_uid;
  if public.person_name_key(v_member) = '' then
    raise exception 'NAME_REQUIRED';
  end if;
  if public.person_name_key(p_account_name) <> public.person_name_key(v_member) then
    raise exception 'REFUND_NAME_MISMATCH';
  end if;

  update public.orders
     set refund_account_name   = trim(p_account_name),
         refund_bank           = trim(p_bank),
         refund_account_number = v_number
   where id = p_order_id;
end $function$;

revoke all on function public.set_order_refund_account(uuid, text, text, text) from public, anon;
grant execute on function public.set_order_refund_account(uuid, text, text, text) to authenticated;


-- 3) ชื่อสมาชิกของออเดอร์ ให้หน้าแอดมินเทียบกับชื่อผู้โอน ------------------------------------
--    (แอดมินอ่าน profiles ตรง ๆ ไม่ได้ · RLS ให้เห็นแค่แถวของตัวเอง)

create or replace function public.admin_order_renter(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  select jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name)
    into v
  from public.orders o
  join public.profiles p on p.id = o.user_id
  where o.id = p_order_id;
  return v;
end $$;

revoke all on function public.admin_order_renter(uuid) from public, anon;
grant execute on function public.admin_order_renter(uuid) to authenticated;


-- ตรวจผล: ชื่อบัญชีรับเงินคืนที่บันทึกไว้แล้วแต่ไม่ตรงกับชื่อสมาชิก (ออเดอร์ที่ยังไม่จบ) — ให้แอดมินตามดู
select o.order_number, o.status, o.refund_account_name,
       trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')) as member_name
from public.orders o
join public.profiles p on p.id = o.user_id
where o.refund_account_name is not null
  and o.status not in ('completed', 'cancelled', 'expired')
  and public.person_name_key(o.refund_account_name)
      <> public.person_name_key(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, ''));
