-- =====================================================================
-- CosMate Step 48a: เพิ่มค่า new / regular ใน enum trust_level
-- ---------------------------------------------------------------------
-- รันไฟล์นี้ "ก่อน" Step 48 และแยกรันคนละครั้ง:
-- Postgres ใช้ค่า enum ที่เพิ่งเพิ่มใน transaction เดียวกันไม่ได้ (เหมือน Step 25a)
-- ค่าเดิม normal / watchlist ลบไม่ได้ (Postgres ลบค่า enum ไม่ได้) — Step 48 ย้าย normal ไปเป็น new / regular
--
-- รันหลัง Step 47 · รันซ้ำได้
-- =====================================================================

alter type public.trust_level add value if not exists 'new';
alter type public.trust_level add value if not exists 'regular';
