-- =====================================================================
-- CosMate Step 56: แปลงรหัสชุดเก่าทั้งหมดเป็นรูปแบบที่ระบบออกเอง <หมวด>-<เลขรัน>-<สี> (Step 55)
-- ---------------------------------------------------------------------
--   NEZUKO-PINK (cosplay)  → CP-0001-PINK   · ป้าย NEZUKO-PINK-M-01 → CP-0001-PINK-M-01
--   GANYU (cosplay, ฟ้า)    → CP-0002-BLUE   · ป้าย GANYU-M-01       → CP-0002-BLUE-M-01
--
--   · เลขรัน: เรียงตามวันที่สร้างชุด ต่อจากเลขสุดท้ายที่มีอยู่ (ชุดที่สร้างหลัง Step 55 ไม่ถูกแตะ)
--             แล้วตั้งตัวรันเลขต่อจากเลขสุดท้าย ชุดใหม่หลังจากนี้จึงไม่ชน
--   · หมวด:   จากหมวดหมู่สินค้า cosplay → CP · fancy → FC · props_shoes → PS
--   · สี:     ① สีที่กำหนดเองในข้อ 0  ② สีท้ายรหัสเดิม (GANYU-BLUE → BLUE)  ③ แท็กสีแรกของชุด
--   · รหัสชุดจริงรายตัวเปลี่ยนตาม · ตัวที่เคยแก้รหัสมือ (ไม่ได้ขึ้นต้นด้วยรหัสเดิม) ไม่ถูกแตะ → แสดงในรายงาน
--   · ออเดอร์และประวัติการเช่าอ้างชุดด้วย id ไม่ใช่รหัส → ข้อมูลเก่าไม่หลุด
--   · ชุดที่แปลงไม่ได้ ข้ามไปและแสดงในตารางผลลัพธ์พร้อมเหตุผล:
--       no_color      ไม่มีสีในรหัสเดิมและไม่มีแท็กสี → กำหนดสีในข้อ 0 แล้วรันซ้ำ
--       bad_category  หมวดหมู่สินค้าไม่ใช่ cosplay/fancy/props_shoes
--       bad_override  สีที่กำหนดในข้อ 0 ไม่อยู่ในรายการ
--
-- !! ป้ายที่ติดชุดจริงไว้แล้วจะไม่ตรงกับระบบ ต้องพิมพ์ป้ายใหม่ — ใช้ตารางผลลัพธ์ที่ 2 (รายตัว) ท้ายไฟล์
--
-- รันหลัง Step 55 · รันซ้ำได้ (ชุดที่แปลงแล้วไม่ถูกแตะซ้ำ)
-- ทำทั้งหมดใน transaction เดียว (พังกลางทางไม่มีอะไรเปลี่ยน)
-- =====================================================================

begin;

-- 0) กำหนดสีเองสำหรับชุดที่ถูกข้าม (ไม่บังคับ) -----------------------------------
--    ใส่รหัสเดิม + สี (ตัวพิมพ์ใหญ่ตามรายการในข้อ 1) เช่น ('NEZUKO', 'PINK')

drop table if exists pg_temp.sku_color_overrides;
create temp table sku_color_overrides (old_prefix text primary key, color text not null);
insert into sku_color_overrides (old_prefix, color) values
  ('__EXAMPLE__', 'BLACK')  -- แถวตัวอย่าง ไม่มีผล · เพิ่มแถวจริงต่อจากนี้ คั่นด้วยจุลภาค
;


-- 1) สีที่รู้จัก: คีย์ + ชื่อไทย (แท็กสีของชุดเก็บได้ทั้งสองแบบ) — ตรงกับ COLOR_OPTIONS + MULTICOLOR ของ Step 36

drop table if exists pg_temp.sku_colors;
create temp table sku_colors (key text primary key, label text not null);
insert into sku_colors (key, label) values
  ('black', 'ดำ'), ('white', 'ขาว'), ('gray', 'เทา'), ('red', 'แดง'), ('pink', 'ชมพู'), ('orange', 'ส้ม'),
  ('yellow', 'เหลือง'), ('green', 'เขียว'), ('blue', 'น้ำเงิน'), ('purple', 'ม่วง'), ('brown', 'น้ำตาล'),
  ('multicolor', 'หลากสี');


-- 2) แผนการแปลงรายชุด ------------------------------------------------------------

drop table if exists pg_temp.sku_plan;
create temp table sku_plan as
with old as (
  -- ทุกชุดที่ยังไม่ใช่รูปแบบใหม่
  select p.id, p.name, p.sku_prefix as old_prefix, p.created_at, p.color_tags, p.costume_category::text as category
    from public.products p
   where p.sku_prefix !~ '^(CP|FC|PS)-[0-9]{4,}-'
),
first_color as (
  -- แท็กสีแรกที่ระบบรู้จัก (ตามลำดับที่ติ๊กไว้)
  select distinct on (o.id) o.id, upper(c.key) as color
    from old o
    cross join lateral unnest(coalesce(o.color_tags, '{}')) with ordinality as t(tag, ord)
    join pg_temp.sku_colors c on c.key = lower(btrim(t.tag)) or c.label = btrim(t.tag)
   order by o.id, t.ord
),
base as (
  select o.id, o.name, o.old_prefix, o.created_at, o.category,
         case o.category when 'cosplay' then 'CP' when 'fancy' then 'FC' when 'props_shoes' then 'PS' end as cat_code,
         ov.color as override,
         coalesce(
           ov.color,
           (select upper(c.key) from pg_temp.sku_colors c where upper(c.key) = split_part(o.old_prefix, '-', 2)),
           fc.color
         ) as color
    from old o
    left join first_color fc on fc.id = o.id
    left join pg_temp.sku_color_overrides ov on ov.old_prefix = o.old_prefix
),
checked as (
  select b.*,
         case
           when b.override is not null and not exists (select 1 from pg_temp.sku_colors c where upper(c.key) = b.override)
             then 'bad_override'
           when b.cat_code is null then 'bad_category'
           when b.color is null then 'no_color'
           else 'ok'
         end as status
    from base b
),
start_at as (
  -- ต่อจากเลขสุดท้ายที่ใช้ไปแล้ว ทั้งในรหัสที่มีอยู่และในตัวรันเลข
  select greatest(
           coalesce((select max(substring(p.sku_prefix from '^(?:CP|FC|PS)-([0-9]+)-')::int)
                       from public.products p
                      where p.sku_prefix ~ '^(CP|FC|PS)-[0-9]{4,}-'), 0),
           (select case when s.is_called then s.last_value else 0 end from public.product_sku_seq s)
         ) as n0
)
select c.*,
       case when c.status = 'ok'
            then (select n0 from start_at)
                 + row_number() over (partition by c.status = 'ok' order by c.created_at, c.id)
       end as n,
       null::text as new_prefix
  from checked c;

update pg_temp.sku_plan
   set new_prefix = cat_code || '-' || lpad(n::text, greatest(4, length(n::text)), '0') || '-' || color
 where status = 'ok';


-- 3) แผนรายตัว: รหัสชุดจริงที่ขึ้นต้นด้วยรหัสเดิมเปลี่ยนตาม · ตัวที่แก้มือไว้คงเดิม -------------

drop table if exists pg_temp.item_plan;
create temp table item_plan as
select pi.id as item_id,
       s.id as product_id,
       s.name,
       v.size::text as size,
       pi.item_code as old_code,
       case when pi.item_code like s.old_prefix || '-%'
            then s.new_prefix || substr(pi.item_code, length(s.old_prefix) + 1)
       end as new_code
  from public.product_items pi
  join public.product_variants v on v.id = pi.variant_id
  join pg_temp.sku_plan s on s.id = v.product_id and s.status = 'ok';


-- 4) แปลง: รหัสรายตัวก่อน แล้วค่อยรหัสอ้างอิง --------------------------------------

update public.product_items pi
   set item_code = ip.new_code
  from pg_temp.item_plan ip
 where ip.item_id = pi.id and ip.new_code is not null;

update public.products p
   set sku_prefix = s.new_prefix
  from pg_temp.sku_plan s
 where s.id = p.id and s.status = 'ok';

-- ตัวรันเลขต่อจากเลขสุดท้ายที่แจกไป (ไม่มีชุดที่แปลง = ไม่แตะ)
select setval('public.product_sku_seq', max(n)) from pg_temp.sku_plan where status = 'ok' having max(n) is not null;

commit;


-- 5) ผลลัพธ์ (ตารางเดียว เพราะ SQL Editor แสดงเฉพาะผลของคำสั่งสุดท้าย) -------------------------
--    · ชุดที่แปลงแล้ว: หนึ่งแถวต่อชุดจริงหนึ่งตัว — ใช้พิมพ์ป้ายใหม่ (กด Export เป็น CSV ได้)
--    · ชุดที่ถูกข้าม: หนึ่งแถวต่อชุด พร้อมเหตุผล อยู่บนสุด

select r."สถานะ", r."ชื่อชุด", r."ไซส์", r."รหัสเดิม", r."รหัสใหม่ (พิมพ์ป้ายนี้)", r."หมายเหตุ"
  from (
    -- ชุดที่ถูกข้าม
    select 0 as ord, s.status as "สถานะ", s.name as "ชื่อชุด", null::text as "ไซส์",
           s.old_prefix as "รหัสเดิม", null::text as "รหัสใหม่ (พิมพ์ป้ายนี้)",
           case s.status
             when 'no_color' then 'ไม่มีสี — ติ๊กสีในหน้าแก้ไขชุด หรือกำหนดสีในข้อ 0 แล้วรันซ้ำ'
             when 'bad_category' then 'หมวดหมู่สินค้าไม่รู้จัก (' || coalesce(s.category, 'ว่าง') || ') — แก้หมวดแล้วรันซ้ำ'
             when 'bad_override' then 'สีในข้อ 0 ไม่อยู่ในรายการ (ใช้ BLACK, WHITE, … ตัวพิมพ์ใหญ่)'
           end as "หมายเหตุ",
           s.old_prefix as sort_key
      from pg_temp.sku_plan s
     where s.status <> 'ok'
    union all
    -- ชุดที่แปลงแล้ว: รายตัว
    select 1, 'ok', ip.name, ip.size, ip.old_code, coalesce(ip.new_code, ip.old_code),
           case when ip.new_code is null then 'รหัสตัวนี้เคยแก้มือ ไม่ได้เปลี่ยน — ตรวจเอง' else '' end,
           coalesce(ip.new_code, ip.old_code)
      from pg_temp.item_plan ip
    union all
    -- ชุดที่แปลงแล้วแต่ยังไม่มีชุดจริงสักตัว: แสดงรหัสอ้างอิง
    select 1, 'ok', s.name, null, s.old_prefix, s.new_prefix, 'ยังไม่มีชุดจริงในระบบ', s.new_prefix
      from pg_temp.sku_plan s
     where s.status = 'ok' and not exists (select 1 from pg_temp.item_plan ip where ip.product_id = s.id)
  ) r
 order by r.ord, r.sort_key;
