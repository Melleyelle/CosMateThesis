-- =====================================================================
-- CosMate Step 55: ระบบออกรหัสอ้างอิงชุด (SKU) เอง — แอดมินไม่ต้องพิมพ์
-- ---------------------------------------------------------------------
-- รูปแบบใหม่: <หมวด>-<เลขรัน 4 หลัก>-<สี> เช่น CP-0042-BLACK → ป้ายชุดจริง CP-0042-BLACK-M-01
--   · หมวด  CP = cosplay · FC = fancy · PS = props_shoes (ตามหมวดหมู่สินค้าในฟอร์ม)
--   · เลขรัน มาจาก sequence ในฐานข้อมูล → ไม่ซ้ำแน่นอน แม้แอดมินสองคนบันทึกพร้อมกัน
--            ฟอร์มขอเลขตอนกดบันทึกเท่านั้น (เปิดฟอร์มแล้วไม่บันทึก ไม่เปลืองเลข)
--            เลขอาจข้ามได้ถ้าบันทึกไม่สำเร็จ — เป็นเรื่องปกติของเลขรัน ไม่กระทบอะไร
--   · สี    เลือกจากรายการสีเดียวกับตัวกรองหน้าลูกค้า (เติมจากสีแรกของชุดให้อัตโนมัติ)
--   · ชื่อย่อจากชื่อตัวละคร (เช่น DOCTOR) ไม่อยู่ในรหัสแล้ว — หน้าเว็บสร้างจากชื่อตัวละครแล้วแสดงคู่กัน
--   · รหัสที่บันทึกแล้วห้ามเปลี่ยน (ป้ายติดชุดจริงไปแล้ว) — หน้าแก้ไขแสดงรหัสแบบล็อก
--   · รหัสรูปแบบเดิม (Step 14: NEZUKO · Step 36: GANYU-BLUE) ยังผ่าน ชุดเก่าใช้ต่อได้ ไม่ต้องแก้
--
-- รันหลัง Step 54 · รันซ้ำได้
-- =====================================================================


-- 1) เลขรันของชุด ---------------------------------------------------------------

create sequence if not exists public.product_sku_seq as integer start with 1 minvalue 1;

-- เลขถัดไปสำหรับชุดใหม่ (แอดมินเท่านั้น) · ฟอร์มเพิ่มชุดเรียกตอนกดบันทึก
create or replace function public.reserve_sku_number()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return nextval('public.product_sku_seq');
end;
$function$;

revoke all on function public.reserve_sku_number() from public, anon;
grant execute on function public.reserve_sku_number() to authenticated;


-- 2) รูปแบบรหัสที่ยอมรับ ------------------------------------------------------------
--    สีต้องตรงกับ SKU_COLORS ใน utils/skuPrefix.ts (← COLOR_OPTIONS ใน utils/customer/filterOptions.ts)
--    MULTICOLOR คงไว้ให้ชุดที่ใช้รหัสแบบ Step 36 ไปแล้ว

alter table public.products drop constraint if exists products_sku_prefix_format;
alter table public.products add constraint products_sku_prefix_format check (
  sku_prefix ~ '^[A-Z0-9]{2,12}$'
  or sku_prefix ~ '^[A-Z0-9]{2,6}-(BLACK|WHITE|GRAY|RED|PINK|ORANGE|YELLOW|GREEN|BLUE|PURPLE|BROWN|MULTICOLOR)$'
  or sku_prefix ~ '^(CP|FC|PS)-[0-9]{4,}-(BLACK|WHITE|GRAY|RED|PINK|ORANGE|YELLOW|GREEN|BLUE|PURPLE|BROWN|MULTICOLOR)$'
);

-- รหัสห้ามซ้ำ (มีตั้งแต่ Step 36 · คงไว้เผื่อรันไฟล์นี้บนฐานที่ยังไม่มี)
create unique index if not exists products_sku_prefix_key on public.products (sku_prefix);
