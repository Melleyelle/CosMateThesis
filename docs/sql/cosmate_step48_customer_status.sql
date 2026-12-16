-- =====================================================================
-- CosMate Step 48: สถานะลูกค้า new / regular (แทนระดับสมาชิก)
-- ---------------------------------------------------------------------
-- กติกา (ยืนยันกับเจ้าของร้าน 16 ธ.ค. 2569):
--   · regular = ออเดอร์เช่าที่ completed ล่าสุด N ออเดอร์ "คืนสะอาด" ทั้งหมด (N = customer_regular_clean_streak, เริ่ม 1)
--     ยังไม่ครบ N ออเดอร์ หรือมีออเดอร์ที่ไม่สะอาด = new
--   · คืนสะอาด = ไม่มีรายการหัก (order_deductions) ที่ยอด > 0 ในประเภทที่นับว่าเป็นความผิดของลูกค้า
--     (customer_fault_deduction_types: late_return, damage, missing_part) และไม่มี lost
--     คืนช้าที่แอดมินกดยกเว้น = ยอด 0 จึงไม่นับ
--     ซักพิเศษ (special_cleaning) ยังหักมัดจำตามปกติ แต่ไม่ทำให้เสียสถานะ regular
--     ค่ารองเท้าที่ร้านหาให้ไม่ได้เป็นยอดคืน ไม่ใช่รายการหัก จึงไม่เกี่ยว
--   · ชุดหาย (lost) → ระงับบัญชีอัตโนมัติ + บันทึก member_access_log (admin_id ว่าง = ระบบ) ให้แอดมินตัดสิน
--     ไม่แบล็กลิสต์อัตโนมัติ
--   · ระบบอัตโนมัติไม่แตะ blacklisted และ watchlist (แอดมินเป็นคนปลดเองเท่านั้น)
--     ตอนเลือกมัดจำและเพดานชุดต่อออเดอร์ (Step 49) ทุกค่าที่ไม่ใช่ regular ถือเป็น new (รวม watchlist)
--   · แอดมินเปลี่ยนเป็น regular เองได้ (action make_regular · ต้องใส่เหตุผล)
--     ออเดอร์ถัดไปที่ completed จะคำนวณใหม่ตามกติกาเดิม
--   · ออเดอร์ซื้ออย่างเดียว (has_rental = false) ไม่นับ
--
-- อัปเดตอัตโนมัติ: trigger หลังออเดอร์เปลี่ยนเป็น completed (ฟังก์ชันตรวจรับคืนบันทึกรายการหักก่อนเปลี่ยนสถานะ)
--
-- protect_profile_columns (เดิมจากฐานข้อมูลจริง · เดิมไม่ได้ผูก trigger ไว้ ไฟล์นี้ผูกให้) ส่วนที่เปลี่ยน:
--   · ฟังก์ชันระบบเขียน trust_level / status ได้ผ่านค่า cosmate.trusted_profile_write (ตั้งใน transaction เท่านั้น)
--   · ล็อก first_name / last_name เมื่อมีออเดอร์ที่จ่ายแล้ว → แก้แล้วได้ error NAME_LOCKED (แอดมินแก้ได้)
--
-- ต้องรัน Step 48a ให้เสร็จก่อน · รันหลัง Step 47 · รันซ้ำได้
-- =====================================================================


-- 1) ค่าเริ่มต้นและค่าตั้ง -------------------------------------------------------

alter table public.profiles alter column trust_level set default 'new';

insert into public.app_settings (key, value) values
  ('customer_regular_clean_streak', '1'::jsonb),
  ('customer_fault_deduction_types', '["late_return", "damage", "missing_part"]'::jsonb)
on conflict (key) do nothing;

-- ถ้าเคยรันไฟล์นี้ฉบับแรก (นับซักพิเศษ) ให้เอาซักพิเศษออก · ค่าที่ร้านแก้เองแบบอื่นไม่แตะ
update public.app_settings
   set value = '["late_return", "damage", "missing_part"]'::jsonb
 where key = 'customer_fault_deduction_types'
   and value = '["late_return", "damage", "missing_part", "special_cleaning"]'::jsonb;

-- ประวัติสิทธิ์: เพิ่ม make_regular
alter table public.member_access_log drop constraint if exists member_access_log_action_check;
alter table public.member_access_log
  add constraint member_access_log_action_check check (action in ('suspend', 'blacklist', 'reactivate', 'make_regular'));


-- 2) ออเดอร์คืนสะอาด / สถานะจากประวัติ -----------------------------------------

create or replace function public.order_is_clean(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select not exists (
    select 1
    from public.order_deductions d
    where d.order_id = p_order_id
      and d.amount > 0
      and (
        d.type = 'lost'
        or d.type in (
          select jsonb_array_elements_text(s.value)
          from public.app_settings s
          where s.key = 'customer_fault_deduction_types'
        )
      )
  );
$function$;

create or replace function public.customer_status_from_history(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  with n as (
    select greatest(coalesce((
      select (s.value #>> '{}')::int from public.app_settings s where s.key = 'customer_regular_clean_streak'
    ), 1), 1) as streak
  ),
  last_orders as (
    select o.id
    from public.orders o
    where o.user_id = p_user_id
      and o.status = 'completed'
      and coalesce(o.has_rental, true)
    order by o.created_at desc
    limit (select streak from n)
  )
  select case
    when (select count(*) from last_orders) < (select streak from n) then 'new'
    when exists (select 1 from last_orders l where not public.order_is_clean(l.id)) then 'new'
    else 'regular'
  end;
$function$;

-- ตั้งสถานะตามประวัติ · ไม่แตะ blacklisted / watchlist
create or replace function public.refresh_customer_status(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_current text;
  v_next    text;
begin
  select p.trust_level::text into v_current from public.profiles p where p.id = p_user_id for update;
  if not found then return null; end if;
  if v_current in ('blacklisted', 'watchlist') then return v_current; end if;

  v_next := public.customer_status_from_history(p_user_id);
  if v_next is distinct from v_current then
    perform set_config('cosmate.trusted_profile_write', 'on', true);
    update public.profiles set trust_level = v_next::public.trust_level where id = p_user_id;
    perform set_config('cosmate.trusted_profile_write', '', true);
  end if;
  return v_next;
end $function$;

revoke all on function public.order_is_clean(uuid) from public, anon, authenticated;
revoke all on function public.customer_status_from_history(uuid) from public, anon, authenticated;
revoke all on function public.refresh_customer_status(uuid) from public, anon, authenticated;


-- 3) หลังออเดอร์ completed: คำนวณสถานะ + ชุดหาย → ระงับบัญชี ------------------------

create or replace function public.orders_customer_status()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_suspended boolean := false;
begin
  if new.status <> 'completed' or old.status = 'completed' or not coalesce(new.has_rental, true) then
    return null;
  end if;

  perform public.refresh_customer_status(new.user_id);

  if exists (select 1 from public.order_deductions d where d.order_id = new.id and d.type = 'lost') then
    perform set_config('cosmate.trusted_profile_write', 'on', true);
    update public.profiles
       set status = 'suspended'
     where id = new.user_id
       and status = 'active'
       and trust_level is distinct from 'blacklisted'
    returning true into v_suspended;
    perform set_config('cosmate.trusted_profile_write', '', true);

    if coalesce(v_suspended, false) then
      insert into public.member_access_log (user_id, admin_id, action, reason)
      values (new.user_id, null, 'suspend',
              'ระบบระงับอัตโนมัติ: ชุดสูญหายในออเดอร์ ' || new.order_number || ' รอแอดมินตัดสิน');
    end if;
  end if;
  return null;
end $function$;

drop trigger if exists orders_customer_status on public.orders;
create trigger orders_customer_status
  after update of status on public.orders
  for each row execute function public.orders_customer_status();


-- 4) กันลูกค้าแก้คอลัมน์สำคัญ + ล็อกชื่อหลังจ่ายเงิน -------------------------------
-- คัดลอกจากนิยามจริงในฐานข้อมูล ส่วนที่เปลี่ยน: ข้ามเมื่อฟังก์ชันระบบตั้ง cosmate.trusted_profile_write · ล็อกชื่อ

create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if auth.uid() is not null
     and not public.is_admin()
     and coalesce(current_setting('cosmate.trusted_profile_write', true), '') <> 'on' then
    new.role        := old.role;
    new.trust_level := old.trust_level;
    new.status      := old.status;
    new.email       := old.email;

    -- ชื่อต้องตรงกับชื่อผู้โอนและบัญชีรับมัดจำคืน (Step 50) จึงล็อกเมื่อมีออเดอร์ที่จ่ายแล้ว
    if (new.first_name is distinct from old.first_name or new.last_name is distinct from old.last_name)
       and exists (
         select 1 from public.orders o
         where o.user_id = old.id
           and o.status::text in ('manual_review', 'paid', 'shipped', 'active', 'returned', 'inspecting', 'completed')
       ) then
      raise exception 'NAME_LOCKED';
    end if;
  end if;
  return new;
end $function$;

-- ตรวจพบ 16 ธ.ค. 2569: ฟังก์ชันนี้มีอยู่แต่ไม่ได้ผูก trigger กับ profiles เลย (มีแค่ profiles_updated_at)
-- ลูกค้าจึงแก้ role / trust_level / status / email ของตัวเองผ่าน API ได้ → ผูกให้ทำงานทุกครั้งที่ UPDATE
drop trigger if exists protect_profile_columns on public.profiles;
create trigger protect_profile_columns
  before update on public.profiles
  for each row execute function public.protect_profile_columns();


-- 5) แอดมินจัดการบัญชี (คัดลอกจาก Step 27) ส่วนที่เปลี่ยน:
--    · เพิ่ม make_regular · reactivate จากแบล็กลิสต์ → คำนวณสถานะใหม่จากประวัติ (แทนค่าเริ่มต้นของคอลัมน์)

create or replace function public.admin_set_member_access(p_user_id uuid, p_action text, p_reason text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_action not in ('suspend', 'blacklist', 'reactivate', 'make_regular') then raise exception 'INVALID_MEMBER_ACTION'; end if;
  if char_length(v_reason) < 3 then raise exception 'MEMBER_REASON_REQUIRED'; end if;
  if p_user_id = auth.uid() then raise exception 'CANNOT_CHANGE_SELF'; end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then raise exception 'MEMBER_NOT_FOUND'; end if;

  if p_action = 'suspend' then
    update public.profiles set status = 'suspended' where id = p_user_id;
  elsif p_action = 'blacklist' then
    update public.profiles set trust_level = 'blacklisted' where id = p_user_id;
  elsif p_action = 'make_regular' then
    if exists (select 1 from public.profiles where id = p_user_id and trust_level = 'blacklisted') then
      raise exception 'MEMBER_BLACKLISTED';
    end if;
    update public.profiles set trust_level = 'regular' where id = p_user_id;
  else
    update public.profiles set status = 'active' where id = p_user_id;
    if exists (select 1 from public.profiles where id = p_user_id and trust_level = 'blacklisted') then
      update public.profiles set trust_level = 'new' where id = p_user_id;
      perform public.refresh_customer_status(p_user_id);
    end if;
  end if;

  insert into public.member_access_log (user_id, admin_id, action, reason)
  values (p_user_id, auth.uid(), p_action, left(v_reason, 300));
end $function$;

revoke all on function public.admin_set_member_access(uuid, text, text) from public, anon;
grant execute on function public.admin_set_member_access(uuid, text, text) to authenticated;


-- 6) ย้ายค่า normal เดิม → new / regular ตามประวัติ ----------------------------------

do $$
declare
  v_id uuid;
begin
  for v_id in select p.id from public.profiles p where p.trust_level::text in ('normal', 'new', 'regular') loop
    perform public.refresh_customer_status(v_id);
  end loop;
end $$;


-- ตรวจผล: ต้องไม่เหลือ normal
select trust_level, count(*) from public.profiles group by 1 order by 1;
