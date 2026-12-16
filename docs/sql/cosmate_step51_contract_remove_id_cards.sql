-- =====================================================================
-- CosMate Step 51: บันทึกการยอมรับสัญญาเช่า + ลบระบบรูปบัตรประชาชน
-- ---------------------------------------------------------------------
-- ก) สัญญาเช่า
--   · orders.contract_accepted_at / contract_version — ตั้งให้อัตโนมัติตอนลูกค้าสร้างออเดอร์ (trigger)
--     หน้า checkout บังคับติ๊กยอมรับเงื่อนไขก่อนเรียก create_order อยู่แล้ว จึงไม่ต้องแก้ create_order / create_booking
--   · เวอร์ชันสัญญาอยู่ที่ app_settings.rental_contract_version
--     แก้ข้อความสัญญาในหน้า /contract (app/contract/page.tsx) แล้วต้องเปลี่ยนเวอร์ชันที่นี่ด้วย
--   · ออเดอร์เก่า (ก่อน Step 51) เป็น null = ไม่มีบันทึก
--
-- ข) ลบระบบรูปบัตรประชาชน (เลิกใช้ตั้งแต่ Step 34)
--   · ลบฟังก์ชันของบัตร · policy ของ bucket id-cards · ตาราง customer_id_cards (ข้อมูลหายถาวร)
--   · คงไว้: ค่า enum awaiting_id (Postgres ลบค่า enum ไม่ได้) · คอลัมน์ orders.id_review_expires_at
--     · release_order_units / order_handover_deadline / close_awaiting_order (ใช้ร่วมกับส่วนอื่น)
--   · bucket id-cards และไฟล์ในนั้น เจ้าของร้านลบเองที่หน้า Storage
--   · ถ้ายังมีฟังก์ชันอื่นอ้างถึง customer_id_cards ไฟล์นี้จะหยุดก่อนลบ (ไม่มีอะไรเปลี่ยน)
--
-- รันหลัง Step 50 · รันซ้ำได้
-- =====================================================================


-- ก) สัญญาเช่า ---------------------------------------------------------------

insert into public.app_settings (key, value) values ('rental_contract_version', '"draft-1"'::jsonb)
on conflict (key) do nothing;

alter table public.orders
  add column if not exists contract_accepted_at timestamptz,
  add column if not exists contract_version text;

-- ลูกค้าสร้างออเดอร์ของตัวเอง (ผ่าน create_order) = ยอมรับสัญญาเวอร์ชันปัจจุบัน
-- แอดมิน/ระบบสร้างแทน (auth.uid() ไม่ใช่เจ้าของ) → ไม่ตั้ง
create or replace function public.orders_stamp_contract()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if auth.uid() is not null and new.user_id = auth.uid() then
    new.contract_accepted_at := now();
    new.contract_version := (select value #>> '{}' from public.app_settings where key = 'rental_contract_version');
  else
    new.contract_accepted_at := null;
    new.contract_version := null;
  end if;
  return new;
end $$;

drop trigger if exists orders_stamp_contract on public.orders;
create trigger orders_stamp_contract
  before insert on public.orders
  for each row execute function public.orders_stamp_contract();

-- หน้า /contract แสดงเวอร์ชัน (ลูกค้าอ่าน app_settings ตรงไม่ได้)
create or replace function public.get_rental_contract_version()
returns text
language sql
stable
security definer
set search_path to ''
as $$
  select value #>> '{}' from public.app_settings where key = 'rental_contract_version';
$$;

revoke all on function public.get_rental_contract_version() from public;
grant execute on function public.get_rental_contract_version() to anon, authenticated;


-- ข) ลบระบบรูปบัตรประชาชน ------------------------------------------------------

-- กันพลาด: ฟังก์ชันที่ไม่อยู่ในรายการลบแต่ยังอ้างถึงตารางบัตร → หยุด
do $$
declare
  v_users text;
begin
  select string_agg(p.oid::regprocedure::text, ', ')
    into v_users
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prosrc ilike '%customer_id_cards%'
    and p.proname not in ('can_upload_id_card', 'submit_my_id_card', 'delete_my_id_card',
                          'expire_awaiting_id_orders', 'cancel_my_awaiting_order',
                          'admin_order_id_card', 'admin_review_id_card',
                          'id_cards_due_for_cleanup', 'mark_id_cards_deleted');
  if v_users is not null then
    raise exception 'ยังมีฟังก์ชันอ้างถึง customer_id_cards: % — ส่งชื่อนี้ให้ผู้พัฒนาก่อนลบ', v_users;
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from cron.job where jobname = 'cosmate-expire-awaiting-id') then
    perform cron.unschedule('cosmate-expire-awaiting-id');
  end if;
end $$;

drop policy if exists id_cards_insert_own on storage.objects;
drop policy if exists id_cards_update_own on storage.objects;
drop policy if exists id_cards_select on storage.objects;

drop function if exists public.submit_my_id_card(boolean);
drop function if exists public.delete_my_id_card();
drop function if exists public.cancel_my_awaiting_order(uuid);
drop function if exists public.admin_order_id_card(uuid);
drop function if exists public.admin_review_id_card(uuid, boolean, text);
drop function if exists public.id_cards_due_for_cleanup();
drop function if exists public.mark_id_cards_deleted(uuid[]);
drop function if exists public.expire_awaiting_id_orders();
drop function if exists public.can_upload_id_card();

drop table if exists public.customer_id_cards;


-- ตรวจผล: ต้องเหลือ 0 ทุกช่อง และ contract_cols = 2
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname ilike '%id_card%')                         as id_card_functions,
  (select count(*) from pg_policies where schemaname = 'storage' and policyname ilike 'id_cards%') as id_card_policies,
  (select count(*) from information_schema.tables
    where table_schema = 'public' and table_name = 'customer_id_cards')                  as id_card_table,
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'orders'
      and column_name in ('contract_accepted_at', 'contract_version'))                   as contract_cols;
