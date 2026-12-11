-- =====================================================================
-- CosMate Step 43: เลิกระบบคิดค่าเช่าอัตโนมัติ → แอดมินกรอกราคาเอง
-- ---------------------------------------------------------------------
-- ยกเลิก 3 ส่วนของระบบอัตโนมัติ (Step 25 / Step 30)
--   1) เติมค่าเช่าจากต้นทุน      → ทำที่หน้าเว็บอย่างเดียว (ฟอร์มไม่เสนอราคาแล้ว) ไม่มีอะไรต้องแก้ในฐานข้อมูล
--   2) ราคา 3 ช่วงตามรอบเช่า     → unit_phase() คืน 'normal' เสมอ ชุดทุกตัวใช้ products.price_normal
--                                  ฟอร์มส่งราคาเดียวกันลง price_new / price_normal / price_old และไม่ล็อกราคา
--   3) ราคาแยกชิ้นตามระดับชิ้น   → ล้าง product_inclusions.price_weight ทุกแถว ชิ้นใช้ rental_price ตายตัว
--                                  (ชิ้นที่เคยคำนวณตามระดับ rental_price เก็บราคาช่วงปกติไว้แล้ว จึงได้ราคานั้นต่อ)
--
-- ไม่แตะ: ตารางมัดจำ deposit_tiers / deposit_override (ยังใช้อยู่) · ช่วงราคาที่บันทึกในออเดอร์เก่า
-- โครงสร้างคอลัมน์/ฟังก์ชันเดิมยังอยู่ครบ (price_new, price_old, locked_phase, piece_prices ฯลฯ) ย้อนกลับได้ถ้าต้องการ
--
-- รันหลัง Step 42 · รันซ้ำได้
-- =====================================================================


-- 1) ราคาเดียวทุกรอบ ----------------------------------------------------------

create or replace function public.unit_phase(p_item_id uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  select 'normal'::text;
$function$;

revoke all on function public.unit_phase(uuid) from public, anon, authenticated;

-- ชุดเดิม: ใช้ราคาปกติเป็นราคาเดียว (ชุดที่ยังไม่มีราคาปกติ ปล่อยไว้ — unit_price ใช้ราคาไซส์เดิม)
update public.products
   set price_new = price_normal,
       price_old = price_normal
 where price_normal is not null
   and (price_new is distinct from price_normal or price_old is distinct from price_normal);

update public.products set price_locked = false where price_locked;
update public.product_items set locked_phase = null where locked_phase is not null;

-- ปิดช่วงชุดเก่าของทั้งร้านด้วย ให้ค่าตั้งตรงกับระบบ
insert into public.app_settings (key, value) values ('price_old_phase_enabled', 'false'::jsonb)
on conflict (key) do update set value = excluded.value;


-- 2) ราคาแยกชิ้นตายตัว --------------------------------------------------------

update public.product_inclusions set price_weight = null where price_weight is not null;

-- admin_set_inclusion_prices (คัดลอกจาก Step 42) ส่วนที่เปลี่ยน: ไม่รับระดับชิ้นแล้ว price_weight = null เสมอ
create or replace function public.admin_set_inclusion_prices(p_product_id uuid, p_prices jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r      jsonb;
  v_shoe uuid;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  for r in select * from jsonb_array_elements(p_prices) loop
    v_shoe := nullif(r ->> 'shoe_product_id', '')::uuid;
    if v_shoe is not null then
      if v_shoe = p_product_id
         or not exists (select 1 from public.products where id = v_shoe and size_system = 'shoes') then
        raise exception 'INVALID_SHOE_PRODUCT';
      end if;
      -- ราคานี้ใช้ทั้งเช่าแยกชิ้น และหักออกตอนลูกค้าไม่รับรองเท้า จึงห้ามว่าง
      if nullif(r ->> 'price', '') is null then
        raise exception 'SHOE_PRICE_REQUIRED';
      end if;
    end if;

    update public.product_inclusions
       set rental_price    = nullif(r ->> 'price', '')::numeric,
           laundry_fee     = nullif(r ->> 'laundry_fee', '')::numeric,
           shoe_product_id = v_shoe,
           -- เลิกคำนวณราคาชิ้นตามระดับ (Step 43) ราคาชิ้นคือ rental_price ที่แอดมินกรอก
           price_weight    = null,
           -- รองเท้ามีสต็อกของตัวเอง ไม่ใช้ค่านี้
           no_substitute   = v_shoe is null and coalesce((r ->> 'no_substitute')::boolean, false),
           -- ประเภทชิ้นสำหรับกาชา · รองเท้าที่มากับชุดไม่เข้ากาชา (ต้องเลือกไซส์รองเท้าแยก)
           slot            = case when v_shoe is null and r ->> 'slot' in ('head', 'top', 'bottom', 'full', 'prop') then r ->> 'slot' end
     where product_id = p_product_id
       and display_order = (r ->> 'display_order')::int;
  end loop;
end $function$;


-- 3) อัปเดตราคา/มัดจำ "เริ่มต้น" ที่เก็บในไซส์ของทุกชุดตามราคาใหม่ -------------------

do $$
declare
  v_id uuid;
begin
  for v_id in select id from public.products loop
    perform public.refresh_display_prices(v_id);
  end loop;
end $$;
