-- =====================================================================
-- CosMate Step 42: ประเภทชิ้นสำหรับกาชามิกซ์ชุด
-- ---------------------------------------------------------------------
-- กาชาสุ่มชิ้นที่เปิดเช่าแยกจากชุดต่างกัน มาประกอบเป็นลุคใหม่ (หน้าหลัก → "สุ่มกาชาปอง")
-- ต้องรู้ว่าชิ้นไหนใส่ตรงไหน จึงเพิ่ม product_inclusions.slot
--   head   = หัว / ผม / หมวก
--   top    = ตัวบน (เสื้อ เสื้อคลุม)
--   bottom = ตัวล่าง (กางเกง กระโปรง)
--   full   = ชุดตัวเดียว (เดรส จั๊มสูท) ใช้แทนตัวบน + ตัวล่าง
--   prop   = อุปกรณ์ / พร็อพถือ
--   null   = ไม่เข้ากาชา
-- ลุคที่สุ่มได้เช่าผ่านระบบเช่าแยกชิ้นเดิม ชิ้นละหนึ่งรายการในตะกร้า (ชิ้นไม่ว่าง = ร้านหาของทดแทน ตาม Step 41)
--
-- รันหลัง Step 41 · รันซ้ำได้
-- =====================================================================

alter table public.product_inclusions
  add column if not exists slot text;

alter table public.product_inclusions drop constraint if exists product_inclusions_slot_check;
alter table public.product_inclusions
  add constraint product_inclusions_slot_check
  check (slot is null or slot in ('head', 'top', 'bottom', 'full', 'prop'));

create index if not exists product_inclusions_slot_idx
  on public.product_inclusions (slot)
  where slot is not null and rental_price is not null;


-- admin_set_inclusion_prices (คัดลอกจาก Step 41) เพิ่ม slot ----------------------
-- update_costume ไม่แตะ slot: ฟอร์มส่ง slot มากับราคาชิ้นทุกครั้งที่บันทึกอยู่แล้ว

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
           -- รองเท้าเป็นราคาตายตัวเสมอ เพราะเป็นส่วนลดตอนไม่รับรองเท้าด้วย
           price_weight    = case when v_shoe is null then nullif(r ->> 'price_weight', '')::smallint end,
           -- รองเท้ามีสต็อกของตัวเอง ไม่ใช้ค่านี้
           no_substitute   = v_shoe is null and coalesce((r ->> 'no_substitute')::boolean, false),
           -- ประเภทชิ้นสำหรับกาชา · รองเท้าที่มากับชุดไม่เข้ากาชา (ต้องเลือกไซส์รองเท้าแยก)
           slot            = case when v_shoe is null and r ->> 'slot' in ('head', 'top', 'bottom', 'full', 'prop') then r ->> 'slot' end
     where product_id = p_product_id
       and display_order = (r ->> 'display_order')::int;
  end loop;
end $function$;
