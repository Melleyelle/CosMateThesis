-- =====================================================================
-- CosMate Step 46: ขนส่งแบบไรเดอร์ส่งด่วน (เฉพาะกรุงเทพฯ) · ค่าส่งเหมาจ่าย 100 บาท
-- ---------------------------------------------------------------------
--   · ไรเดอร์เป็น "ขนส่งอีกเจ้า" ของการจัดส่ง (delivery_method = 'ship', ship_carrier = 'rider')
--     จึงใช้กติกาวันที่/ช่วงล็อก/ขั้นแพ็กและส่ง/การคืน เหมือนการจัดส่งเดิมทุกอย่าง
--   · ค่าส่งอ่านจาก app_settings.ship_carrier_fees -> 'rider' (ตั้ง 100 · ลบ key = ปิดไรเดอร์)
--   · รับเฉพาะที่อยู่ในกรุงเทพฯ: ตรวจด้วย trigger บน orders (ครอบทั้ง create_booking และ create_order)
--   · แอดมินกรอก "เลขงานในแอปไรเดอร์" (Grab/Lalamove ฯลฯ) ในช่องเลขพัสดุเดิม
--
-- ไม่คัดลอก create_booking / create_order ทั้งก้อน: แก้แค่รายชื่อขนส่งที่รับ ในนิยามที่รันอยู่จริง
-- รันหลัง Step 45 · รันซ้ำได้
-- =====================================================================


-- 1) คอลัมน์ ship_carrier รับ 'rider' ---------------------------------------

alter table public.orders drop constraint if exists orders_ship_carrier_check;
alter table public.orders
  add constraint orders_ship_carrier_check
  check (ship_carrier in ('ems', 'kerry', 'flash', 'jt', 'rider'));


-- 2) ค่าส่งไรเดอร์ 100 บาท (รันซ้ำไม่ทับราคาที่แก้ไว้แล้ว) --------------------

update public.app_settings
   set value = value || jsonb_build_object('rider', 100)
 where key = 'ship_carrier_fees'
   and not (value ? 'rider');

insert into public.app_settings (key, value)
select 'ship_carrier_fees',
       jsonb_build_object('ems', coalesce(public.setting_int('shipping_flat_rate'), 0), 'rider', 100)
where not exists (select 1 from public.app_settings where key = 'ship_carrier_fees');


-- 3) create_booking / create_order รับรหัส 'rider' ----------------------------
-- แทนที่รายชื่อขนส่งในนิยามที่รันอยู่จริง (สิทธิ์ GRANT เดิมคงอยู่เพราะเป็น create or replace)

do $$
declare
  r      record;
  v_old  constant text := $q$('ems', 'kerry', 'flash', 'jt')$q$;
  v_new  constant text := $q$('ems', 'kerry', 'flash', 'jt', 'rider')$q$;
begin
  for r in
    select p.proname, pg_get_functiondef(p.oid) as def
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('create_booking', 'create_order')
  loop
    if position(v_new in r.def) > 0 then
      continue; -- รันซ้ำ: แก้ไปแล้ว
    end if;
    if position(v_old in r.def) = 0 then
      raise exception 'Step 46: ไม่พบรายชื่อขนส่งใน %() — ต้องแก้ฟังก์ชันเอง', r.proname;
    end if;
    execute replace(r.def, v_old, v_new);
  end loop;
end $$;


-- 4) ไรเดอร์ส่งได้เฉพาะกรุงเทพฯ -----------------------------------------------
-- จังหวัดเป็นข้อความที่ลูกค้าพิมพ์เอง → รับ "กรุงเทพมหานคร", "กรุงเทพฯ", "กทม", "Bangkok"

create or replace function public.is_bangkok_province(p_province text)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select regexp_replace(lower(coalesce(p_province, '')), '[[:space:].]', '', 'g')
         ~ '^(จังหวัด|จ)?(กรุงเทพ|กทม|bangkok|bkk)';
$function$;

create or replace function public.orders_rider_bangkok_only()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.ship_carrier = 'rider'
     and (tg_op = 'INSERT'
          or new.ship_carrier is distinct from old.ship_carrier
          or new.ship_province is distinct from old.ship_province)
     and not public.is_bangkok_province(new.ship_province) then
    raise exception 'RIDER_BANGKOK_ONLY';
  end if;
  return new;
end $function$;

drop trigger if exists orders_rider_bangkok_only on public.orders;
create trigger orders_rider_bangkok_only
  before insert or update of ship_carrier, ship_province on public.orders
  for each row execute function public.orders_rider_bangkok_only();


-- ตรวจผล: ship_carrier_fees มี "rider": 100 · ทั้งสองฟังก์ชันมี 'rider'
select public.get_ship_carrier_fees() as ship_carrier_fees;
select p.proname, position('''rider''' in pg_get_functiondef(p.oid)) > 0 as accepts_rider
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('create_booking', 'create_order');
