-- =====================================================================
-- CosMate Step 47: ยอดเสี่ยงสุทธิของชุดจริง + มัดจำสมาชิกใหม่ + ค่าตั้งช่วยแอดมินตั้งราคา
-- ---------------------------------------------------------------------
-- ยอดเสี่ยงสุทธิ (ต่อชุดจริง 1 ตัว · นิยามเดียวใช้ทุกที่):
--   ต้นทุนแบบชุด − ค่าเช่าสะสม (unit_rental_income) − ค่าเช่าทั้งชุดปัจจุบัน (unit_price) − มัดจำปกติ (unit_deposit)
--   ≤ 0 = คืนทุนแล้ว · ไม่ได้กรอกต้นทุน = ยังไม่คืนทุน (ยอดเสี่ยงเป็น null)
--   ใช้มัดจำปกติในสูตรเสมอ เพื่อไม่ให้การเลือกมัดจำ (Step 49) วนกลับมาอ้างตัวเอง
--
--   · products.deposit_new_member: มัดจำสมาชิกใหม่ แอดมินกรอกเอง (ว่าง = ใช้มัดจำปกติ)
--     ยังไม่มีผลกับการจองใน Step นี้ · create_booking เริ่มใช้ใน Step 49
--   · ค่าตั้งใน app_settings (ใช้ในฟอร์มแอดมินเท่านั้น ไม่มีผลกับราคาที่ลูกค้าจ่าย):
--       rent_payback_target   เป้าคืนทุน (ครั้ง)            ค่าเช่าแนะนำ = ต้นทุน ÷ เป้า + ส่วนเผื่อ
--       rent_risk_margin      ส่วนเผื่อความเสี่ยงในค่าเช่า (บาท)
--       rent_round_to         ปัดค่าเช่าแนะนำขึ้นเป็นทวีคูณของค่านี้ (50 = ลงท้าย 0 หรือ 50)
--       payback_warn_rounds   คืนทุนเกินกี่ครั้งให้ขึ้นคำเตือนสีเหลือง
--     insert แบบ do nothing: รันซ้ำไม่ทับค่าที่ร้านแก้ไว้
--   · admin_set_product_pricing: รับค่าเช่าช่องเดียว + มัดจำสมาชิกใหม่ · ล้างต้นทุนที่เคยกรอกแล้วไม่ได้
--     (ลบตัวเก่า 3 และ 7 พารามิเตอร์ทิ้ง)
--   · admin_unit_rental_stats: เพิ่ม net_risk / recovered (ต้อง drop ก่อนเพราะคอลัมน์ผลลัพธ์เปลี่ยน)
--   · admin_inventory_unit_stats: สถิติชุดจริงทุกตัวสำหรับหน้าคลังชุด
--   · admin_pricing_settings: ค่าตั้งด้านบนสำหรับฟอร์ม
--
-- รันหลัง Step 46 · รันซ้ำได้
-- =====================================================================


-- 1) คอลัมน์และค่าตั้ง -------------------------------------------------------

alter table public.products add column if not exists deposit_new_member numeric;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_deposit_new_member_check') then
    alter table public.products
      add constraint products_deposit_new_member_check check (deposit_new_member is null or deposit_new_member >= 0);
  end if;
end $$;

insert into public.app_settings (key, value) values
  ('rent_payback_target', '5'::jsonb),
  ('rent_risk_margin',    '30'::jsonb),
  ('rent_round_to',       '50'::jsonb),
  ('payback_warn_rounds', '8'::jsonb)
on conflict (key) do nothing;


-- 2) ยอดเสี่ยงสุทธิ ----------------------------------------------------------

create or replace function public.unit_net_risk(p_item_id uuid)
returns numeric
language sql
stable
security definer
set search_path to ''
as $function$
  select case when p.cost_price is null then null
              else p.cost_price
                   - public.unit_rental_income(pi.id)
                   - coalesce(public.unit_price(pi.id), 0)
                   - coalesce(public.unit_deposit(pi.id), 0)
         end
  from public.product_items pi
  join public.product_variants pv on pv.id = pi.variant_id
  join public.products p on p.id = pv.product_id
  where pi.id = p_item_id;
$function$;

-- คืนทุนแล้ว = ยอดเสี่ยง ≤ 0 · ไม่มีต้นทุน (null) = ยังไม่คืนทุน
create or replace function public.unit_recovered(p_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(public.unit_net_risk(p_item_id) <= 0, false);
$function$;

revoke all on function public.unit_net_risk(uuid) from public, anon, authenticated;
revoke all on function public.unit_recovered(uuid) from public, anon, authenticated;


-- 3) สถิติรายตัวในหน้าแก้ชุด (เพิ่ม net_risk / recovered) ---------------------

drop function if exists public.admin_unit_rental_stats(uuid);

create function public.admin_unit_rental_stats(p_product_id uuid)
returns table (
  item_id uuid, completed_rentals integer, wear_rounds numeric, rental_income numeric,
  phase text, next_price numeric, next_deposit numeric, net_risk numeric, recovered boolean
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
  select pi.id, public.unit_completed_rentals(pi.id), public.unit_wear_rounds(pi.id), public.unit_rental_income(pi.id),
         public.unit_phase(pi.id), public.unit_price(pi.id), public.unit_deposit(pi.id),
         public.unit_net_risk(pi.id), public.unit_recovered(pi.id)
  from public.product_items pi
  join public.product_variants pv on pv.id = pi.variant_id
  where pv.product_id = p_product_id;
end $function$;

revoke all on function public.admin_unit_rental_stats(uuid) from public, anon;
grant execute on function public.admin_unit_rental_stats(uuid) to authenticated;


-- 4) สถิติชุดจริงทุกตัวสำหรับหน้าคลังชุด ---------------------------------------

create or replace function public.admin_inventory_unit_stats()
returns table (
  product_id uuid, item_id uuid, item_code text, size text, condition_status text,
  completed_rentals integer, rental_income numeric, net_risk numeric, recovered boolean
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
  select pv.product_id, pi.id, pi.item_code, pv.size::text, pi.condition_status::text,
         public.unit_completed_rentals(pi.id), public.unit_rental_income(pi.id),
         public.unit_net_risk(pi.id), public.unit_recovered(pi.id)
  from public.product_items pi
  join public.product_variants pv on pv.id = pi.variant_id
  order by pv.product_id, pi.item_code;
end $function$;

revoke all on function public.admin_inventory_unit_stats() from public, anon;
grant execute on function public.admin_inventory_unit_stats() to authenticated;


-- 5) ค่าตั้งสำหรับฟอร์มราคา ----------------------------------------------------

create or replace function public.admin_pricing_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return (
    select jsonb_object_agg(s.key, s.value)
    from public.app_settings s
    where s.key in ('rent_payback_target', 'rent_risk_margin', 'rent_round_to', 'payback_warn_rounds')
  );
end $function$;

revoke all on function public.admin_pricing_settings() from public, anon;
grant execute on function public.admin_pricing_settings() to authenticated;


-- 6) บันทึกราคา: ค่าเช่าช่องเดียว + มัดจำสมาชิกใหม่ ---------------------------------
-- ค่าเช่าลง price_new / price_normal / price_old เท่ากัน (ช่วงราคาเลิกใช้ตั้งแต่ Step 43) · ไม่ล็อกราคา

drop function if exists public.admin_set_product_pricing(uuid, numeric, numeric);
drop function if exists public.admin_set_product_pricing(uuid, numeric, numeric, numeric, numeric, numeric, boolean);

create or replace function public.admin_set_product_pricing(
  p_product_id uuid,
  p_cost_price numeric,
  p_deposit_override numeric,
  p_deposit_new_member numeric,
  p_price numeric
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_old_cost numeric;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_price is null
     or least(coalesce(p_cost_price, 0), coalesce(p_deposit_override, 0), coalesce(p_deposit_new_member, 0), p_price) < 0 then
    raise exception 'INVALID_PRICING';
  end if;

  select p.cost_price into v_old_cost from public.products p where p.id = p_product_id for update;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;

  -- ต้นทุนที่เคยกรอกแล้วล้างไม่ได้ (ชุดเดิมที่ยังไม่มีต้นทุนยังบันทึกแบบว่างได้ ฟอร์มชุดใหม่บังคับกรอกเอง)
  if p_cost_price is null and v_old_cost is not null then
    raise exception 'COST_REQUIRED';
  end if;

  update public.products
     set cost_price         = p_cost_price,
         deposit_override   = p_deposit_override,
         deposit_new_member = p_deposit_new_member,
         price_new          = p_price,
         price_normal       = p_price,
         price_old          = p_price,
         price_locked       = false
   where id = p_product_id;

  perform public.refresh_display_prices(p_product_id);
end $function$;

revoke all on function public.admin_set_product_pricing(uuid, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function public.admin_set_product_pricing(uuid, numeric, numeric, numeric, numeric) to authenticated;
