-- =====================================================================
-- CosMate Step 37: แปลงรหัสชุดเก่าเป็นรูปแบบ <ชื่อย่อ>-<สี> (ทั้งรหัสอ้างอิงและรหัสชุดจริงรายตัว)
-- ---------------------------------------------------------------------
--   NEZUKO + แท็กสีแรกของชุด (ชมพู/pink) → NEZUKO-PINK · NEZUKO-M-01 → NEZUKO-PINK-M-01
--   · ออเดอร์และประวัติการเช่าอ้างชุดด้วย id ไม่ใช่รหัส → เปลี่ยนรหัสแล้วข้อมูลเก่าไม่หลุด
--   · รหัสรายตัวที่ไม่ได้ขึ้นต้นด้วยรหัสอ้างอิงเดิม (เคยแก้มือ) ไม่ถูกแตะ
--   · ชุดที่แปลงอัตโนมัติไม่ได้ ข้ามไปและแสดงในตารางผลลัพธ์ท้ายไฟล์พร้อมเหตุผล:
--       no_color       ไม่มีแท็กสีที่ระบบรู้จัก
--       name_too_long  รหัสเดิมยาวเกิน 6 ตัว (ต้องเลือกชื่อย่อเอง)
--       duplicate      รหัสใหม่ชนกับชุดอื่น (ชุดที่สร้างก่อนได้รหัสไป)
--       bad_override   รหัสที่กรอกในข้อ 0 ผิดรูปแบบ
--     → ใส่รหัสที่ต้องการในข้อ 0 แล้วรันไฟล์นี้ซ้ำ (ชุดที่แปลงแล้วไม่ถูกแตะซ้ำ)
--
-- รันหลัง Step 36 · รันซ้ำได้ · ทำทั้งหมดใน transaction เดียว (พังกลางทางไม่มีอะไรเปลี่ยน)
-- =====================================================================

begin;

-- 0) กำหนดรหัสใหม่เองสำหรับชุดที่ถูกข้าม (ไม่บังคับ) ---------------------------
--    เช่น ('KOCHOUSHINOBU', 'SHINOB-PURPLE') · ใช้ได้กับทุกชุดรหัสเก่า ไม่เฉพาะที่ถูกข้าม

drop table if exists pg_temp.sku_overrides;
create temp table sku_overrides (old_prefix text primary key, new_prefix text not null);
insert into sku_overrides (old_prefix, new_prefix) values
  ('__EXAMPLE__', '__EXAMPLE__')  -- แถวตัวอย่าง ไม่มีผล · เพิ่มแถวจริงต่อจากนี้ คั่นด้วยจุลภาค
;


-- 1) สีที่รู้จัก: คีย์ + ชื่อไทย (แท็กสีของชุดเก็บได้ทั้งสองแบบ) — ตรงกับ COLOR_OPTIONS -----

drop table if exists pg_temp.sku_colors;
create temp table sku_colors (key text primary key, label text not null);
insert into sku_colors (key, label) values
  ('black', 'ดำ'), ('white', 'ขาว'), ('gray', 'เทา'), ('red', 'แดง'), ('pink', 'ชมพู'), ('orange', 'ส้ม'),
  ('yellow', 'เหลือง'), ('green', 'เขียว'), ('blue', 'น้ำเงิน'), ('purple', 'ม่วง'), ('brown', 'น้ำตาล'),
  ('multicolor', 'หลากสี');


-- 2) แผนการแปลง ------------------------------------------------------------

drop table if exists pg_temp.sku_plan;
create temp table sku_plan as
with legacy as (
  select p.id, p.name, p.sku_prefix as old_prefix, p.created_at, p.color_tags
    from public.products p
   where p.sku_prefix ~ '^[A-Z0-9]{2,12}$'
),
first_color as (
  -- แท็กสีแรกที่ระบบรู้จัก (ตามลำดับที่ติ๊กไว้)
  select distinct on (l.id) l.id, upper(c.key) as color
    from legacy l
    cross join lateral unnest(coalesce(l.color_tags, '{}')) with ordinality as t(tag, ord)
    join pg_temp.sku_colors c on c.key = lower(btrim(t.tag)) or c.label = btrim(t.tag)
   order by l.id, t.ord
),
proposed as (
  select l.id, l.name, l.old_prefix, l.created_at, fc.color, o.new_prefix as override,
         coalesce(o.new_prefix, case when length(l.old_prefix) <= 6 and fc.color is not null
                                     then l.old_prefix || '-' || fc.color end) as new_prefix
    from legacy l
    left join first_color fc on fc.id = l.id
    left join pg_temp.sku_overrides o on o.old_prefix = l.old_prefix
)
select pr.*,
       case
         when pr.override is not null and pr.override !~ '^[A-Z0-9]{2,6}-(BLACK|WHITE|GRAY|RED|PINK|ORANGE|YELLOW|GREEN|BLUE|PURPLE|BROWN|MULTICOLOR)$'
           then 'bad_override'
         when pr.new_prefix is null and pr.color is null then 'no_color'
         when pr.new_prefix is null then 'name_too_long'
         when exists (select 1 from public.products x where x.sku_prefix = pr.new_prefix and x.id <> pr.id) then 'duplicate'
         when row_number() over (partition by pr.new_prefix order by pr.created_at, pr.id) > 1 then 'duplicate'
         else 'ok'
       end as status
  from proposed pr;


-- 3) แปลงชุดที่ผ่าน: รหัสรายตัวก่อน (อ้าง old_prefix) แล้วค่อยรหัสอ้างอิง --------------

update public.product_items pi
   set item_code = s.new_prefix || substr(pi.item_code, length(s.old_prefix) + 1)
  from public.product_variants v
  join pg_temp.sku_plan s on s.id = v.product_id and s.status = 'ok'
 where pi.variant_id = v.id
   and pi.item_code like s.old_prefix || '-%';

update public.products p
   set sku_prefix = s.new_prefix
  from pg_temp.sku_plan s
 where s.id = p.id and s.status = 'ok';

commit;


-- 4) ผลลัพธ์: แปลงแล้วกี่ชุด และชุดที่ถูกข้าม ----------------------------------------

select status,
       old_prefix as "รหัสเดิม",
       new_prefix as "รหัสใหม่",
       name as "ชื่อชุด",
       case status
         when 'ok' then 'แปลงแล้ว'
         when 'no_color' then 'ไม่มีแท็กสี — ติ๊กสีในหน้าแก้ไขชุด หรือกำหนดรหัสในข้อ 0'
         when 'name_too_long' then 'รหัสเดิมยาวเกิน 6 ตัว — กำหนดชื่อย่อในข้อ 0'
         when 'duplicate' then 'ชนกับชุดอื่น — กำหนดรหัสอื่นในข้อ 0 (เช่น เติมเลขท้ายชื่อย่อ)'
         when 'bad_override' then 'รหัสในข้อ 0 ผิดรูปแบบ (ชื่อย่อ 2–6 ตัว + สีจากรายการ)'
       end as "หมายเหตุ"
  from pg_temp.sku_plan
 order by status = 'ok', old_prefix;
