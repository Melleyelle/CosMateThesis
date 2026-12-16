-- =====================================================================
-- CosMate Step 52: เก็บกวาดค่าตั้ง "ราคาตามช่วงอายุชุด" ที่เลิกใช้ตั้งแต่ Step 43
-- ---------------------------------------------------------------------
-- ลบ: get_price_phase_settings · admin_set_price_phase_settings · app_settings 2 ค่า (price_old_phase_enabled, price_old_after_rentals)
--      ไม่มีหน้าเว็บเรียกใช้แล้ว (ค่าเช่าแอดมินกรอกเอง + ระบบเสนอจากต้นทุน Step 47)
-- คงไว้: คอลัมน์ price_new / price_old / locked_phase · unit_phase() (คืน 'normal' เสมอ)
--      เพราะ unit_price / unit_options / admin_set_product_pricing และออเดอร์เก่าใน order_items ยังใช้อยู่
-- ถ้ายังมีฟังก์ชันอื่นอ้างถึงค่าตั้งเหล่านี้ ไฟล์นี้จะหยุดก่อนลบ (ไม่มีอะไรเปลี่ยน)
--
-- รันหลัง Step 51 · รันซ้ำได้
-- =====================================================================

do $$
declare
  v_users text;
begin
  select string_agg(p.oid::regprocedure::text, ', ')
    into v_users
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and (p.prosrc ilike '%price_old_phase_enabled%' or p.prosrc ilike '%price_old_after_rentals%'
         or p.prosrc ilike '%get_price_phase_settings%')
    and p.proname not in ('get_price_phase_settings', 'admin_set_price_phase_settings');
  if v_users is not null then
    raise exception 'ยังมีฟังก์ชันใช้ค่าตั้งช่วงราคา: % — ส่งชื่อนี้ให้ผู้พัฒนาก่อนลบ', v_users;
  end if;
end $$;

drop function if exists public.get_price_phase_settings();
drop function if exists public.admin_set_price_phase_settings(boolean, int);
delete from public.app_settings where key in ('price_old_phase_enabled', 'price_old_after_rentals');

-- ตรวจผล: ต้องเป็น 0 ทั้งสองช่อง
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like '%price_phase_settings%')            as phase_functions,
  (select count(*) from public.app_settings
    where key in ('price_old_phase_enabled', 'price_old_after_rentals'))                 as phase_settings;
