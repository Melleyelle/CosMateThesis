-- =====================================================================
-- CosMate Step 57: สัญญาเช่าฉบับใหม่ + ตั้งค่าหลังร้านให้ตรงกับข้อความในสัญญา
-- ---------------------------------------------------------------------
-- ข้อความสัญญาอยู่ที่ app/components/customer/ContractDialog.tsx (ป๊อปอัปในหน้าชำระเงิน)
-- ตัวเลขในสัญญาที่ระบบใช้คำนวณจริง ต้องตรงกับ app_settings:
--   · ค่าปรับคืนช้า วันละ 150 บาทต่อออเดอร์          → late_fee_per_day
--   · ช้าเกิน 7 วัน ถือว่าชุดหาย                      → overdue_lost_days
--   · โอนมัดจำคืนภายใน 72 ชั่วโมงหลังตรวจเสร็จ        → deposit_return_hours
--   · เลขฉบับสัญญาที่บันทึกลงออเดอร์ตอนลูกค้ายอมรับ   → rental_contract_version
--
-- ออเดอร์เก่ายังเก็บฉบับเดิม (draft-1) ที่ลูกค้ายอมรับไว้ · ออเดอร์ใหม่หลังรันจะได้ฉบับนี้
-- แก้ข้อความสัญญาครั้งต่อไป → เปลี่ยน rental_contract_version อีกครั้ง
--
-- รันซ้ำได้ (ถ้ามีค่าอยู่แล้วจะทับด้วยค่าในไฟล์นี้)
-- =====================================================================

insert into public.app_settings (key, value) values
  ('rental_contract_version', '"2026-12-22"'::jsonb),
  ('late_fee_per_day',        '150'::jsonb),
  ('overdue_lost_days',       '7'::jsonb),
  ('deposit_return_hours',    '72'::jsonb)
on conflict (key) do update set value = excluded.value;

-- ตรวจผล: ต้องได้ 4 แถวตามค่าด้านบน
select key, value
from public.app_settings
where key in ('rental_contract_version', 'late_fee_per_day', 'overdue_lost_days', 'deposit_return_hours')
order by key;
