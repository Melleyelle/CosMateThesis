-- =====================================================================
-- CosMate Step 36: รหัสอ้างอิงชุดรูปแบบ <ชื่อย่อ>-<สี> (เช่น GANYU-BLUE → ป้ายชุด GANYU-BLUE-M-01)
-- ---------------------------------------------------------------------
--   · ชื่อย่อ A–Z/0–9 ยาว 2–6 ตัว · สีเป็นคีย์ตัวพิมพ์ใหญ่ชุดเดียวกับตัวกรองสีหน้าลูกค้า
--     (ต้องตรงกับ SKU_COLORS ใน utils/skuPrefix.ts ← COLOR_OPTIONS ใน utils/customer/filterOptions.ts)
--   · รหัสรูปแบบเดิม (Step 14: A–Z/0–9 ยาว 2–12 ไม่มีขีด) ยังผ่าน — ชุดเก่าไม่ต้องแก้
--     ฝั่งเว็บบังคับให้ชุดใหม่และชุดที่เปลี่ยนรหัสใช้รูปแบบใหม่
--   · รหัสห้ามซ้ำกัน (unique) — ถ้ามี unique constraint ชื่อ products_sku_prefix_key อยู่แล้วจะข้ามไป
--
-- รันหลัง Step 35 · รันซ้ำได้
-- =====================================================================

alter table public.products drop constraint if exists products_sku_prefix_format;
alter table public.products add constraint products_sku_prefix_format check (
  sku_prefix ~ '^[A-Z0-9]{2,12}$'
  or sku_prefix ~ '^[A-Z0-9]{2,6}-(BLACK|WHITE|GRAY|RED|PINK|ORANGE|YELLOW|GREEN|BLUE|PURPLE|BROWN|MULTICOLOR)$'
);

-- กันรหัสซ้ำที่ระดับฐานข้อมูล (หน้าเว็บเช็กให้ก่อนแล้ว แต่สองคนบันทึกพร้อมกันยังหลุดได้)
create unique index if not exists products_sku_prefix_key on public.products (sku_prefix);
