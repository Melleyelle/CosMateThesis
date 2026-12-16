-- =====================================================================
-- CosMate Step 53: ส่งด่วนไรเดอร์ (กรุงเทพฯ และปริมณฑล) · เก็บค่าส่งปลายทาง
-- ---------------------------------------------------------------------
--   · วิธีรับชุดใหม่ orders.delivery_method = 'rider' (เดิม ship / pickup)
--     ลูกค้าจ่ายค่าไรเดอร์ให้ไรเดอร์เองตอนรับชุด → shipping_fee = 0 ไม่อยู่ใน grand_total
--     ห้ามหักค่าส่งจากมัดจำในทุกกรณี (ระบบไม่มีรายการหักแบบค่าส่งอยู่แล้ว)
--   · ใช้ได้เฉพาะจังหวัดใน app_settings.rider_provinces · เปิด/ปิดที่ rider_enabled
--     ตรวจทั้งใน create_booking และ create_order (ซื้ออย่างเดียว) ไม่พึ่งหน้าเว็บ
--   · วันกันก่อนส่ง rider_buffer_days_before (ค่าเริ่ม 0 = ส่งวันใส่ได้)
--     ส่งวันนี้ได้ถ้าจองก่อน pickup_cutoff_hour (ใช้ร่วมกับรับเองที่ร้าน)
--   · ส่งของ: admin_ship_rider ไม่บังคับเลขพัสดุ กรอกแอป/ลิงก์ติดตามได้ (ไม่บังคับ) ยังบังคับรูปแพ็ก + เช็กลิสต์
--   · คืนของ: ลูกค้ากด "เรียกไรเดอร์แล้ว" พร้อมลิงก์/เลขอ้างอิง (submit_rider_return) → หยุดนับวันคืนช้า
--     ไม่กด = นับถึงเวลาที่ร้านกดรับของ (admin_receive_and_inspect วิธีคืน 'rider')
--     คืนแบบไรเดอร์ได้เมื่อที่อยู่ของออเดอร์อยู่ในพื้นที่ แม้ร้านปิด rider_enabled ไปแล้ว
--   · แทน Step 46 (ไรเดอร์แบบค่าส่งเหมา 100 บาท): ลบ trigger/ฟังก์ชันของ Step 46 และ rider ใน ship_carrier_fees
--
-- create_booking / quote_lines คัดลอกจาก Step 49 (ตรงกับที่รันจริง) · get_unavailable_start_dates จาก Step 41
-- admin_receive_and_inspect / enforce_order_tracking / earliest_start_date คัดลอกจากนิยามที่รันจริง (16 ธ.ค. 2569)
-- create_order แก้เฉพาะจุดในนิยามที่รันจริง · ส่วนที่เปลี่ยนมีป้าย "Step 53"
-- รันหลัง Step 49 · รันซ้ำได้
-- =====================================================================


-- 0) ต้องรัน Step 49 ก่อน ---------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'create_booking'
       and pg_get_functiondef(p.oid) like '%member_unit_options%') then
    raise exception 'Step 53: ต้องรัน Step 49 ก่อน (create_booking ยังไม่ใช่เวอร์ชัน Step 49)';
  end if;
  if exists (select 1 from public.orders where ship_carrier = 'rider') then
    raise exception 'Step 53: มีออเดอร์ไรเดอร์แบบ Step 46 อยู่ (ship_carrier = rider) ต้องตัดสินใจเรื่องออเดอร์เหล่านั้นก่อน';
  end if;
end $$;


-- 1) ค่าตั้ง (รันซ้ำไม่ทับค่าที่ร้านแก้แล้ว) ---------------------------------------------
--   rider_provinces: เทียบแบบ "ขึ้นต้นด้วย" หลังตัด จังหวัด/จ./ฯ/จุด/เว้นวรรค → "กรุงเทพ" ครอบ "กรุงเทพมหานคร" และ "กรุงเทพฯ"
--   ชื่อเรียกอื่นที่ลูกค้าพิมพ์ (กทม, Bangkok) ใส่เป็นรายการแยก

insert into public.app_settings (key, value) values
  ('rider_enabled',            'true'::jsonb),
  ('rider_provinces',          '["กรุงเทพ", "กทม", "bangkok", "นนทบุรี", "ปทุมธานี"]'::jsonb),
  ('rider_fee_estimate_min',   '80'::jsonb),
  ('rider_fee_estimate_max',   '200'::jsonb),
  ('rider_buffer_days_before', '0'::jsonb)
on conflict (key) do nothing;


-- 2) ลบไรเดอร์แบบ Step 46 -----------------------------------------------------------

do $$
declare
  v_users text;
begin
  select string_agg(p.proname, ', ') into v_users
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname not in ('orders_rider_bangkok_only', 'is_bangkok_province')
     and p.prosrc like '%is_bangkok_province%';
  if v_users is not null then
    raise exception 'Step 53: ฟังก์ชันเหล่านี้ยังใช้ is_bangkok_province: % — ไม่ได้ลบอะไร', v_users;
  end if;
end $$;

drop trigger if exists orders_rider_bangkok_only on public.orders;
drop function if exists public.orders_rider_bangkok_only();
drop function if exists public.is_bangkok_province(text);

update public.app_settings
   set value = value - 'rider'
 where key = 'ship_carrier_fees' and value ? 'rider';


-- 3) คอลัมน์และ constraint ของ orders ---------------------------------------------------

alter table public.orders
  add column if not exists rider_app text,   -- แอปที่ร้านใช้เรียกไรเดอร์ (Grab, Lalamove ฯลฯ) ไม่บังคับ
  add column if not exists rider_ref text;   -- ลิงก์ติดตามหรือเลขอ้างอิงงานส่ง ไม่บังคับ

alter table public.orders drop constraint if exists orders_rider_info_len;
alter table public.orders
  add constraint orders_rider_info_len
  check (char_length(coalesce(rider_app, '')) <= 50 and char_length(coalesce(rider_ref, '')) <= 500);

alter table public.orders drop constraint if exists orders_delivery_method_check;
alter table public.orders
  add constraint orders_delivery_method_check
  check (delivery_method in ('ship', 'pickup', 'rider'));

-- ไรเดอร์ต้องมีที่อยู่เหมือนจัดส่ง
alter table public.orders drop constraint if exists orders_ship_needs_address;
alter table public.orders
  add constraint orders_ship_needs_address
  check (delivery_method not in ('ship', 'rider')
         or (ship_address is not null and ship_province is not null and ship_postal_code is not null));

-- ไรเดอร์ไม่ใช่ขนส่ง → ไม่มี ship_carrier
alter table public.orders drop constraint if exists orders_rider_no_carrier;
alter table public.orders
  add constraint orders_rider_no_carrier
  check (delivery_method <> 'rider' or ship_carrier is null);

alter table public.orders drop constraint if exists orders_ship_carrier_check;
alter table public.orders
  add constraint orders_ship_carrier_check
  check (ship_carrier in ('ems', 'kerry', 'flash', 'jt'));

alter table public.orders drop constraint if exists orders_return_method_check;
alter table public.orders
  add constraint orders_return_method_check
  check (return_method in ('ship', 'walk_in', 'rider'));


-- 4) ตัวช่วย -------------------------------------------------------------------------

-- ชื่อจังหวัดสำหรับเทียบ: ตัวเล็ก · ตัดเว้นวรรค จุด ฯ · ตัด "จังหวัด" หรือ "จ." ข้างหน้า
-- ("จันทบุรี" ไม่โดนตัด เพราะ จ ตามด้วยสระ ไม่ใช่พยัญชนะ)
create or replace function public.rider_province_key(p_province text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select regexp_replace(
           regexp_replace(lower(coalesce(p_province, '')), '[[:space:].ฯ]', '', 'g'),
           '^(จังหวัด|จ(?=[ก-ฮ]))', '');
$function$;

create or replace function public.rider_setting_int(p_key text, p_default int)
returns int
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce((
    select case when s.value #>> '{}' ~ '^\d+$' then (s.value #>> '{}')::int end
      from public.app_settings s where s.key = p_key), p_default);
$function$;

create or replace function public.rider_enabled()
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce((
    select lower(s.value #>> '{}') in ('true', 't', '1', 'on')
      from public.app_settings s where s.key = 'rider_enabled'), false);
$function$;

-- จังหวัดอยู่ในพื้นที่ไรเดอร์ไหม (ไม่ดูว่าร้านเปิดไรเดอร์อยู่หรือเปล่า)
create or replace function public.rider_area_ok(p_province text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select public.rider_province_key(p_province) <> ''
     and exists (
       select 1
         from public.app_settings s,
              jsonb_array_elements_text(case when jsonb_typeof(s.value) = 'array' then s.value else '[]'::jsonb end) e
        where s.key = 'rider_provinces'
          and char_length(public.rider_province_key(e)) >= 2
          and starts_with(public.rider_province_key(p_province), public.rider_province_key(e)));
$function$;

-- วันกันก่อนวันใส่ตามวิธีรับชุด: รับเอง 0 · ไรเดอร์ rider_buffer_days_before · จัดส่ง buffer_days_before
create or replace function public.delivery_buffer_before(p_delivery_method text)
returns int
language sql
stable
security definer
set search_path to ''
as $function$
  select case p_delivery_method
           when 'pickup' then 0
           when 'rider'  then greatest(public.rider_setting_int('rider_buffer_days_before', 0), 0)
           else public.setting_int('buffer_days_before')
         end;
$function$;

-- ค่าตั้งสำหรับหน้าเว็บ (ไม่ต้องล็อกอิน)
create or replace function public.get_rider_settings()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select jsonb_build_object(
    'enabled', public.rider_enabled(),
    'provinces', coalesce((select s.value from public.app_settings s
                            where s.key = 'rider_provinces' and jsonb_typeof(s.value) = 'array'), '[]'::jsonb),
    'fee_min', public.rider_setting_int('rider_fee_estimate_min', 80),
    'fee_max', public.rider_setting_int('rider_fee_estimate_max', 200),
    'buffer_days_before', public.delivery_buffer_before('rider'));
$function$;

revoke all on function public.rider_setting_int(text, int) from public, anon, authenticated;
revoke all on function public.rider_enabled() from public, anon, authenticated;
revoke all on function public.rider_area_ok(text) from public, anon, authenticated;
revoke all on function public.delivery_buffer_before(text) from public, anon, authenticated;
revoke all on function public.get_rider_settings() from public;
grant execute on function public.get_rider_settings() to anon, authenticated;


-- 5) วันใส่เร็วสุด (คัดลอกจากที่รันจริง) เพิ่มกรณีไรเดอร์ ---------------------------------

create or replace function public.earliest_start_date(p_delivery_method text)
returns date
language sql
stable security definer
set search_path to ''
as $function$
  select case
    when p_delivery_method = 'pickup' then
      (now() at time zone 'Asia/Bangkok')::date
      + coalesce(public.setting_int('pickup_lead_days'), 0)
      + case
          when coalesce(public.setting_int('pickup_lead_days'), 0) = 0
           and extract(hour from (now() at time zone 'Asia/Bangkok')) >= coalesce(public.setting_int('pickup_cutoff_hour'), 15)
          then 1 else 0
        end
    -- Step 53: ไรเดอร์ = วันนี้ + วันกันของไรเดอร์ · ส่งวันนี้ได้ถ้าจองก่อนเวลาตัดรอบเดียวกับรับเองที่ร้าน
    when p_delivery_method = 'rider' then
      (now() at time zone 'Asia/Bangkok')::date
      + public.delivery_buffer_before('rider')
      + case
          when public.delivery_buffer_before('rider') = 0
           and extract(hour from (now() at time zone 'Asia/Bangkok')) >= coalesce(public.setting_int('pickup_cutoff_hour'), 15)
          then 1 else 0
        end
    else
      (now() at time zone 'Asia/Bangkok')::date
      + greatest(coalesce(public.setting_int('min_lead_days'), public.setting_int('buffer_days_before')),
                 public.setting_int('buffer_days_before'))
  end;
$function$;


-- 6) create_booking (คัดลอกจาก Step 49) -------------------------------------------------

create or replace function public.create_booking(
  p_items jsonb,
  p_ship_name text,
  p_ship_phone text,
  p_ship_address text,
  p_ship_subdistrict text,
  p_ship_district text,
  p_ship_province text,
  p_ship_postal_code text,
  p_note text default null::text,
  p_delivery_method text default 'ship'::text,
  p_ship_carrier text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid      uuid := auth.uid();
  v_profile  public.profiles%rowtype;
  v_delivery text := coalesce(p_delivery_method, 'ship');
  v_before   int  := public.delivery_buffer_before(coalesce(p_delivery_method, 'ship')); -- Step 53: ตามวิธีรับ
  v_after    int  := public.setting_int('buffer_days_after');
  v_max_pend int  := public.setting_int('max_pending_orders_per_user');
  v_shipping numeric := public.setting_int('shipping_flat_rate');
  v_today    date := (now() at time zone 'Asia/Bangkok')::date;
  v_earliest date;
  v_min_days   int     := coalesce(public.setting_int('min_rental_days'), 1);
  v_max_days   int     := coalesce(public.setting_int('max_rental_days'), 10);
  v_extra_rate numeric := coalesce(public.setting_int('extra_day_rate'), 100);
  v_piece_pct  numeric := coalesce(public.setting_int('piece_extra_day_percent'), 50);
  v_window     int     := 120; -- ช่วงเปิดจอง ให้ตรงกับ DAYS_AHEAD ของหน้าเว็บ

  -- ขนส่ง (Step 20) · ไม่ส่งมา = EMS ให้หน้าเว็บเวอร์ชันเก่ายังจองได้
  v_carrier  text := coalesce(nullif(p_ship_carrier, ''), 'ems');
  v_fees     jsonb := (select s.value from public.app_settings s where s.key = 'ship_carrier_fees');

  v_order_id uuid;
  v_order_no text;
  v_item     jsonb;
  v_variant  public.product_variants%rowtype;
  v_start    date;
  v_end      date;
  v_range    daterange;
  v_unit     uuid;
  v_inserted boolean;
  v_rental   numeric := 0;
  v_deposit  numeric := 0;
  v_laundry  numeric := 0;
  v_grand    numeric;

  v_req_pieces   jsonb;
  v_piece_ids    text[];
  v_piece_rows   jsonb;
  v_piece_count  int;
  v_req_count    int;
  v_item_rental  numeric;
  v_item_deposit numeric;
  v_item_laundry numeric;
  v_days_raw     jsonb;
  v_days         int;
  v_base_rental  numeric;
  v_day_rate     numeric;
  v_extra_fee    numeric;

  -- รองเท้าที่มากับชุด (Step 19)
  v_line_id       uuid;
  v_shoe_inc_id   uuid;
  v_shoe_product  uuid;
  v_shoe_price    numeric;
  v_shoe_req      uuid;
  v_wants_shoe    boolean;
  v_shoe_variant  uuid;
  v_shoe_sub      boolean; -- ยอมรับคู่ใกล้เคียงถ้าไซส์ที่เลือกไม่ว่าง (Step 29)

  -- ราคา/มัดจำตามตัว (Step 21 → 25)
  v_is_pieces     boolean;
  v_unit_price    numeric;
  v_unit_deposit  numeric;
  v_unit_phase    text;
  v_shoe_cut      numeric;
  v_round_weight  numeric;

  -- ชิ้นที่ไม่ว่างแล้วร้านหาของทดแทน (Step 41)
  v_sub_ok        boolean; -- ลูกค้ายอมรับของทดแทน
  v_need          uuid[];
  v_need_consent  boolean;

  -- Step 49: มัดจำตามสถานะลูกค้า
  v_is_new        boolean;
  v_max_sets      int := greatest(coalesce((
                      select (s.value #>> '{}')::int from public.app_settings s where s.key = 'new_member_max_sets'), 2), 1);
  v_dep_kind      text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found or v_profile.status <> 'active' or v_profile.trust_level = 'blacklisted' then
    raise exception 'ACCOUNT_NOT_ALLOWED';
  end if;

  -- Step 49: ชื่อ-นามสกุลต้องตรงกับบัญชีที่ใช้โอนเงิน จึงต้องมีก่อนจอง
  if coalesce(btrim(v_profile.first_name), '') = '' or coalesce(btrim(v_profile.last_name), '') = '' then
    raise exception 'NAME_REQUIRED';
  end if;
  v_is_new := v_profile.trust_level::text <> 'regular';

  if v_delivery not in ('ship', 'pickup', 'rider') then -- Step 53: เพิ่ม rider
    raise exception 'INVALID_DELIVERY_METHOD';
  end if;
  -- จัดส่ง/ไรเดอร์ต้องมีที่อยู่ · รับเองไม่มีวันขนส่งและไม่มีค่าส่ง
  if v_delivery in ('ship', 'rider') and (
       coalesce(trim(p_ship_address), '') = ''
       or coalesce(trim(p_ship_province), '') = ''
       or coalesce(trim(p_ship_postal_code), '') = '') then
    raise exception 'INVALID_ADDRESS';
  end if;
  if v_delivery = 'pickup' then
    v_shipping := 0;
    v_carrier  := null;
  elsif v_delivery = 'rider' then
    -- Step 53: ไรเดอร์เก็บค่าส่งปลายทาง ลูกค้าจ่ายไรเดอร์เอง · ตรวจเปิด/พื้นที่ที่นี่ ไม่พึ่งหน้าเว็บ
    if not public.rider_enabled() then
      raise exception 'RIDER_DISABLED';
    end if;
    if not public.rider_area_ok(p_ship_province) then
      raise exception 'RIDER_OUT_OF_AREA';
    end if;
    v_shipping := 0;
    v_carrier  := null;
  else
    -- ขนส่งต้องเปิดอยู่ใน ship_carrier_fees · ไม่มีค่าตั้งนี้ = ใช้ shipping_flat_rate
    -- Step 53: rider ไม่ใช่ขนส่งแล้ว (เลิกแบบ Step 46)
    if v_carrier not in ('ems', 'kerry', 'flash', 'jt')
       or (v_fees is not null and not (v_fees ? v_carrier)) then
      raise exception 'INVALID_CARRIER';
    end if;
    if v_fees is not null then
      v_shipping := (v_fees ->> v_carrier)::numeric;
    end if;
  end if;
  v_earliest := public.earliest_start_date(v_delivery);

  if jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 10 then
    raise exception 'INVALID_ITEMS';
  end if;

  -- Step 49: ลูกค้า new เช่าทั้งชุดได้ไม่เกินจำนวนที่ตั้งไว้ (ชิ้นแยก/กาชาไม่นับ)
  if v_is_new and (
       select count(*) from jsonb_array_elements(p_items) x
       where not (jsonb_typeof(x -> 'pieces') = 'array' and jsonb_array_length(x -> 'pieces') > 0)
     ) > v_max_sets then
    raise exception 'NEW_MEMBER_SET_LIMIT';
  end if;

  if (select count(*) from public.orders o
       where o.user_id = v_uid and o.status = 'pending_payment') >= v_max_pend then
    raise exception 'TOO_MANY_PENDING_ORDERS';
  end if;

  v_order_no := 'CM'
    || to_char(now() at time zone 'Asia/Bangkok', 'YYYYMMDD')
    || lpad(nextval('public.order_number_seq')::text, 4, '0');

  insert into public.orders (
    order_number, user_id, status, delivery_method, ship_carrier,
    ship_name, ship_phone, ship_address, ship_subdistrict, ship_district,
    ship_province, ship_postal_code, customer_note
  ) values (
    v_order_no, v_uid,
    'pending_payment',
    v_delivery, v_carrier,
    p_ship_name, p_ship_phone,
    case when v_delivery = 'pickup' then null else p_ship_address end,
    case when v_delivery = 'pickup' then null else p_ship_subdistrict end,
    case when v_delivery = 'pickup' then null else p_ship_district end,
    case when v_delivery = 'pickup' then null else p_ship_province end,
    case when v_delivery = 'pickup' then null else p_ship_postal_code end,
    p_note
  ) returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select pv.* into v_variant
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
    where pv.id = (v_item ->> 'variant_id')::uuid
      and p.status = 'active';
    if not found then
      raise exception 'VARIANT_NOT_FOUND';
    end if;

    v_days_raw := v_item -> 'rental_days';
    if coalesce(jsonb_typeof(v_days_raw), '') <> 'number'
       or (v_days_raw::text)::numeric <> trunc((v_days_raw::text)::numeric) then
      raise exception 'INVALID_RENTAL_DAYS';
    end if;
    v_days := (v_days_raw::text)::int;
    if v_days < v_min_days or v_days > v_max_days then
      raise exception 'INVALID_RENTAL_DAYS';
    end if;

    -- รายการรองเท้าของชุดนี้ (ถ้ามี)
    v_shoe_inc_id := null;
    v_shoe_product := null;
    v_shoe_price := 0;
    select pi.id, pi.shoe_product_id, coalesce(pi.rental_price, 0)
      into v_shoe_inc_id, v_shoe_product, v_shoe_price
    from public.product_inclusions pi
    where pi.product_id = v_variant.product_id
      and pi.shoe_product_id is not null
    limit 1;
    v_shoe_req := nullif(v_item ->> 'shoe_variant_id', '')::uuid;
    v_shoe_sub := coalesce(v_item -> 'shoe_substitute' = 'true'::jsonb, false);
    v_sub_ok   := coalesce(v_item -> 'substitute' = 'true'::jsonb, false);

    v_req_pieces := v_item -> 'pieces';
    v_is_pieces := jsonb_typeof(v_req_pieces) = 'array' and jsonb_array_length(v_req_pieces) > 0;
    v_shoe_cut := 0;
    if v_is_pieces then
      select count(distinct x) into v_req_count from jsonb_array_elements_text(v_req_pieces) x;
      v_piece_ids := array(select jsonb_array_elements_text(v_req_pieces));

      -- ราคาชิ้นขึ้นกับตัวที่ได้ คิดในลูปเลือกตัวด้านล่าง
      select count(*), coalesce(sum(coalesce(pi.laundry_fee, 0)), 0)
        into v_piece_count, v_item_laundry
      from public.product_inclusions pi
      where pi.product_id = v_variant.product_id
        and pi.rental_price is not null
        and pi.id::text = any (v_piece_ids);

      if v_piece_count <> v_req_count then
        raise exception 'INVALID_PIECES';
      end if;

      -- แยกชิ้น: เอารองเท้าก็ต่อเมื่อติ๊กชิ้นรองเท้า
      v_wants_shoe := v_shoe_inc_id is not null
        and exists (select 1 from jsonb_array_elements_text(v_req_pieces) x where x = v_shoe_inc_id::text);
      if v_wants_shoe and v_shoe_req is null then
        raise exception 'SHOE_SIZE_REQUIRED';
      end if;
    else
      v_piece_rows   := null;
      v_item_laundry := v_variant.laundry_fee;
      v_day_rate     := v_extra_rate;

      -- ทั้งชุด: ส่งไซส์รองเท้ามา = รับรองเท้า · ไม่ส่ง = ไม่รับ หักราคารองเท้าออก (มัดจำเท่าเดิม)
      v_wants_shoe := v_shoe_inc_id is not null and v_shoe_req is not null;
      if v_shoe_inc_id is not null and v_shoe_req is null then
        v_shoe_cut := v_shoe_price;
      end if;
    end if;

    -- ส่งไซส์รองเท้ามาทั้งที่ชุดไม่มีรองเท้า หรือไม่ได้เลือกชิ้นรองเท้า
    if v_shoe_req is not null and not v_wants_shoe then
      raise exception 'INVALID_SHOE';
    end if;

    if v_wants_shoe then
      select pv.id into v_shoe_variant
      from public.product_variants pv
      join public.products p on p.id = pv.product_id
      where pv.id = v_shoe_req
        and pv.product_id = v_shoe_product
        and p.status = 'active';
      if not found then
        raise exception 'INVALID_SHOE';
      end if;
    end if;

    v_start := (v_item ->> 'start_date')::date;
    if v_start < v_earliest then
      raise exception 'START_DATE_TOO_SOON';
    end if;

    v_end := v_start + v_days;
    if v_end > v_today + v_window then
      raise exception 'DATE_UNAVAILABLE';
    end if;
    v_range := daterange(v_start - v_before, v_end + v_after, '[]');

    -- ตัวที่ไม่ต้องใช้ของทดแทนก่อน แล้วค่าเช่าถูกสุด (unit_options) · ค่าเช่าทั้งชุดและมัดจำล็อกตามตัวที่ได้
    -- Step 49: ลูกค้า new ได้ตัวที่คืนทุนแล้วก่อน (member_unit_options)
    v_inserted := false;
    v_need_consent := false;
    for v_unit, v_unit_price, v_unit_deposit, v_unit_phase in
      select f.item_id, f.price, f.deposit, f.phase
      from public.member_unit_options(v_variant.id, v_range, case when v_is_pieces then v_piece_ids end, v_is_new) f
      order by f.rank
    loop
      -- ล็อกชุดจริงตัวนี้ก่อนดูชิ้นที่ไม่ว่าง: การจองแยกชิ้นไม่อยู่ใต้ no_double_booking แล้ว
      -- สองออเดอร์ที่แย่งตัวเดียวกันจะเข้าคิวกันตรงนี้ และคนที่สองเห็นรายการของคนแรกหลังได้ล็อก
      perform 1 from public.product_items where id = v_unit for update;
      -- ระหว่างรอล็อก ตัวนี้อาจถูกเช่าทั้งชุดไปแล้ว
      continue when exists (
        select 1 from public.order_items oi
        where oi.product_item_id = v_unit and oi.is_blocking and public.line_is_full(oi.pieces) and oi.blocked_during && v_range);
      v_need := public.unit_need(v_unit, v_range, case when v_is_pieces then v_piece_ids end);
      continue when exists (
        select 1 from public.product_inclusions inc where inc.id = any (v_need) and inc.no_substitute);
      if cardinality(v_need) > 0 and not v_sub_ok then
        v_need_consent := true;
        continue;
      end if;

      if v_is_pieces then
        v_base_rental := public.pieces_rent(v_variant.product_id, v_unit_price, v_piece_ids);
        select jsonb_agg(jsonb_build_object(
                 'id', pi.id, 'name', pi.name,
                 'rental_price', pp.price, 'laundry_fee', coalesce(pi.laundry_fee, 0))
               order by pi.display_order)
          into v_piece_rows
        from public.product_inclusions pi
        join public.piece_prices(v_variant.product_id, v_unit_price) pp on pp.inclusion_id = pi.id
        where pi.id::text = any (v_piece_ids);
        v_day_rate     := ceil(least(v_base_rental * v_piece_pct / 100.0, v_extra_rate));
        -- Step 49: มัดจำแยกชิ้น + ส่วนต่างมัดจำสมาชิกใหม่ตามสัดส่วน
        select d.deposit, d.kind into v_item_deposit, v_dep_kind
        from public.line_deposit(v_unit, v_unit_price, v_unit_deposit, v_base_rental, v_is_new) d;
        v_round_weight := case when v_unit_price > 0 then round(least(v_base_rental / v_unit_price, 1), 2) else 1 end;
      else
        v_base_rental  := greatest(v_unit_price - v_shoe_cut, 0);
        -- Step 49: มัดจำตามสถานะลูกค้าและการคืนทุนของตัวนี้
        select d.deposit, d.kind into v_item_deposit, v_dep_kind
        from public.line_deposit(v_unit, v_unit_price, v_unit_deposit, null, v_is_new) d;
        v_round_weight := 1;
      end if;
      v_extra_fee   := (v_days - 1) * v_day_rate;
      v_item_rental := v_base_rental + v_extra_fee;
      begin
        insert into public.order_items (
          order_id, variant_id, product_item_id,
          start_date, end_date, blocked_during,
          rental_price, deposit_amount, laundry_fee, pieces,
          rental_days, base_rental_price, extra_day_rate, extra_days_fee, round_no, price_phase, round_weight,
          deposit_kind
        ) values (
          v_order_id, v_variant.id, v_unit,
          v_start, v_end, v_range,
          v_item_rental, v_item_deposit, v_item_laundry, v_piece_rows,
          v_days, v_base_rental, v_day_rate, v_extra_fee, public.unit_completed_rentals(v_unit) + 1, v_unit_phase, v_round_weight,
          v_dep_kind
        ) returning id into v_line_id;
        v_inserted := true;
      exception when exclusion_violation then
        null;
      end;

      if v_inserted then
        -- ชิ้นที่ร้านต้องหาของทดแทน · ยอดคืนถ้าหาไม่ได้ = ราคาเช่าแยกของชิ้นนั้นตามตัวที่ได้
        insert into public.order_item_substitutes (order_item_id, inclusion_id, piece_name, amount)
        select v_line_id, inc.id, inc.name, coalesce(pp.price, 0)
        from public.product_inclusions inc
        left join public.piece_prices(v_variant.product_id, v_unit_price) pp on pp.inclusion_id = inc.id
        where inc.id = any (v_need)
        order by inc.display_order;
        exit;
      end if;
    end loop;

    if not v_inserted then
      -- มีตัวที่จองได้ถ้ายอมรับของทดแทน → ให้หน้าเว็บถามลูกค้า
      if v_need_consent then
        raise exception 'PIECES_NEED_SUBSTITUTE';
      end if;
      raise exception 'DATE_UNAVAILABLE';
    end if;

    -- รองเท้าคู่จริง: ช่วงล็อกเดียวกับชุด · ราคา/มัดจำ/ค่าซัก 0 เพราะรวมอยู่ในรายการชุดแล้ว
    if v_wants_shoe then
      v_inserted := false;
      for v_unit in
        select pi.id
        from public.product_items pi
        where pi.variant_id = v_shoe_variant
          and pi.condition_status = 'available'
        order by pi.item_code
      loop
        begin
          insert into public.order_items (
            order_id, variant_id, product_item_id, parent_item_id,
            start_date, end_date, blocked_during,
            rental_price, deposit_amount, laundry_fee, pieces,
            rental_days, base_rental_price, extra_day_rate, extra_days_fee
          ) values (
            v_order_id, v_shoe_variant, v_unit, v_line_id,
            v_start, v_end, v_range,
            0, 0, 0, null,
            v_days, 0, 0, 0
          );
          v_inserted := true;
          exit;
        exception when exclusion_violation then
          null;
        end;
      end loop;

      -- ไม่มีคู่ว่าง: ยอมรับคู่ใกล้เคียง = จองชุดได้ ร้านจัดหาเอง (ราคาเต็ม · หาไม่ได้คืนค่ารองเท้าตามราคานี้)
      if not v_inserted then
        if not v_shoe_sub then
          raise exception 'SHOE_UNAVAILABLE';
        end if;
        update public.order_items
           set shoe_sourcing_variant_id = v_shoe_variant,
               shoe_sourcing_size       = (select pv.size from public.product_variants pv where pv.id = v_shoe_variant),
               shoe_sourcing_status     = 'pending',
               shoe_sourcing_amount     = v_shoe_price
         where id = v_line_id;
      end if;
    end if;

    v_rental  := v_rental  + v_item_rental;
    v_deposit := v_deposit + v_item_deposit;
    v_laundry := v_laundry + v_item_laundry;
  end loop;

  v_grand := v_rental + v_deposit + v_laundry + v_shipping;

  update public.orders
     set rental_total  = v_rental,
         deposit_total = v_deposit,
         laundry_total = v_laundry,
         shipping_fee  = v_shipping,
         grand_total   = v_grand
   where id = v_order_id;

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_no,
    'grand_total', v_grand,
    'status', 'pending_payment'
  );
end $function$;


-- 7) quote_lines (คัดลอกจาก Step 49) วันกันก่อนส่งตามวิธีรับ ------------------------------

create or replace function public.quote_lines(p_items jsonb, p_delivery_method text default 'ship')
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_before  int := public.delivery_buffer_before(p_delivery_method); -- Step 53: รวมไรเดอร์
  v_after   int := public.setting_int('buffer_days_after');
  v_item    jsonb;
  v_variant public.product_variants%rowtype;
  v_start   date;
  v_days    int;
  v_range   daterange;
  v_unit    record;
  v_taken   jsonb := '[]'::jsonb; -- [{item, from, to}] ตัวที่รายการก่อนหน้าในตะกร้าจองไปแล้ว
  v_pieces  numeric;
  v_ids     text[];
  v_line    jsonb;
  v_result  jsonb := '[]'::jsonb;
  v_is_new  boolean := not public.customer_is_regular(auth.uid()); -- Step 49 · ไม่ล็อกอิน = new
  v_dep     record;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 20 then
    return '[]'::jsonb;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_line := null;
    v_start := null;
    begin
      select * into v_variant from public.product_variants where id = (v_item ->> 'variant_id')::uuid;
      v_start := (v_item ->> 'start_date')::date;
      v_days  := greatest(coalesce((v_item ->> 'rental_days')::int, 1), 1);
    exception when others then
      v_variant := null;
    end;

    if v_variant.id is not null and v_start is not null then
      v_range := daterange(v_start - v_before, v_start + v_days + v_after, '[]');
      v_ids := case when jsonb_typeof(v_item -> 'pieces') = 'array' and jsonb_array_length(v_item -> 'pieces') > 0
                    then array(select jsonb_array_elements_text(v_item -> 'pieces')) end;
      -- ลำดับเดียวกับ create_booking (Step 49: ลูกค้า new ได้ตัวที่คืนทุนแล้วก่อน)
      for v_unit in
        select * from public.member_unit_options(v_variant.id, v_range, v_ids, v_is_new) f order by f.rank
      loop
        continue when exists (
          select 1 from jsonb_array_elements(v_taken) t
          where (t ->> 'item')::uuid = v_unit.item_id
            and daterange((t ->> 'from')::date, (t ->> 'to')::date, '[]') && v_range
        );
        v_taken := v_taken || jsonb_build_object('item', v_unit.item_id, 'from', lower(v_range), 'to', upper(v_range) - 1);

        v_pieces := case when v_ids is not null then public.pieces_rent(v_variant.product_id, v_unit.price, v_ids) end;
        select * into v_dep from public.line_deposit(v_unit.item_id, v_unit.price, v_unit.deposit, v_pieces, v_is_new);

        -- substitutes = ชิ้นที่ไม่ว่างในวันนั้น ร้านจะหาของใกล้เคียงให้ (ลูกค้าต้องยอมรับก่อนจอง)
        v_line := jsonb_build_object(
          'price', v_unit.price, 'deposit', v_dep.deposit, 'phase', v_unit.phase,
          'deposit_kind', v_dep.kind, 'recovered', public.unit_recovered(v_unit.item_id),
          'substitutes', coalesce((
            select jsonb_agg(jsonb_build_object('id', inc.id, 'name', inc.name) order by inc.display_order)
            from public.product_inclusions inc where inc.id = any (v_unit.need)), '[]'::jsonb));
        exit;
      end loop;
    end if;

    v_result := v_result || jsonb_build_array(coalesce(v_line, 'null'::jsonb));
  end loop;
  return v_result;
end $function$;


-- 8) get_unavailable_start_dates (คัดลอกจาก Step 41) รับ 'rider' ---------------------------

do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'get_unavailable_start_dates'
       and pg_get_functiondef(p.oid) like '%public.unit_need(%') then
    raise exception 'Step 53: get_unavailable_start_dates ที่รันอยู่ไม่ใช่เวอร์ชัน Step 41 — ต้องตรวจก่อนแทนที่';
  end if;
end $$;

create or replace function public.get_unavailable_start_dates(
  p_variant_id uuid,
  p_days_ahead integer default 180,
  p_rental_days integer default 1,
  p_delivery_method text default 'ship'::text,
  p_shoe_variant_id uuid default null
)
returns setof date
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_min int := coalesce(public.setting_int('min_rental_days'), 1);
  v_max int := coalesce(public.setting_int('max_rental_days'), 10);
begin
  if p_rental_days is null or p_rental_days < v_min or p_rental_days > v_max then
    raise exception 'INVALID_RENTAL_DAYS';
  end if;
  if p_delivery_method is null or p_delivery_method not in ('ship', 'pickup', 'rider') then -- Step 53
    raise exception 'INVALID_DELIVERY_METHOD';
  end if;

  return query
  with cfg as (
    select public.delivery_buffer_before(p_delivery_method) as b, -- Step 53: รวมไรเดอร์
           public.setting_int('buffer_days_after') as a,
           public.earliest_start_date(p_delivery_method) as earliest,
           (now() at time zone 'Asia/Bangkok')::date as today
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
    where pv.id = p_variant_id and p.status = 'active'
  )
  select (cfg.today + g)::date
  from cfg, generate_series(0, least(p_days_ahead, 365)) as g
  where
    (cfg.today + g) < cfg.earliest
    or (cfg.today + g) + p_rental_days > cfg.today + 120
    or not exists (
      select 1
      from public.product_items pi
      where pi.variant_id = p_variant_id
        and pi.condition_status = 'available'
        and not exists (
          select 1
          from public.order_items oi
          where oi.product_item_id = pi.id
            and oi.is_blocking
            and public.line_is_full(oi.pieces)
            and oi.blocked_during && daterange(
                  (cfg.today + g) - cfg.b,
                  (cfg.today + g) + p_rental_days + cfg.a,
                  '[]')
        )
        and not exists (
          select 1
          from public.product_inclusions inc
          where inc.no_substitute
            and inc.id = any (public.unit_need(
                  pi.id,
                  daterange((cfg.today + g) - cfg.b, (cfg.today + g) + p_rental_days + cfg.a, '[]'),
                  null))
        )
    )
    -- เลือกไซส์รองเท้ามาด้วย → รองเท้าไซส์นั้นต้องมีคู่ว่างในช่วงเดียวกันด้วย
    or (
      p_shoe_variant_id is not null
      and not exists (
        select 1
        from public.product_items pi
        where pi.variant_id = p_shoe_variant_id
          and pi.condition_status = 'available'
          and not exists (
            select 1
            from public.order_items oi
            where oi.product_item_id = pi.id
              and oi.is_blocking
              and oi.blocked_during && daterange(
                    (cfg.today + g) - cfg.b,
                    (cfg.today + g) + p_rental_days + cfg.a,
                    '[]')
          )
      )
    );
end $function$;


-- 9) create_order: ออเดอร์ซื้ออย่างเดียวส่งไรเดอร์ได้ (แก้เฉพาะจุดในนิยามที่รันจริง) -------------
--   ออเดอร์ที่มีชุดเช่าส่งต่อให้ create_booking ซึ่งตรวจไรเดอร์แล้ว

do $$
declare
  v_def text;
  v_old text;
  v_new text;
  v_ln  constant text := E'\n';
begin
  select replace(pg_get_functiondef(p.oid), E'\r\n', E'\n') into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'create_order';
  if v_def is null then raise exception 'Step 53: ไม่พบ create_order'; end if;
  if position('RIDER_OUT_OF_AREA' in v_def) > 0 then
    return; -- รันซ้ำ: แก้ไปแล้ว
  end if;

  -- ก) รับวิธี rider
  v_old := $q$if v_delivery not in ('ship', 'pickup') then raise exception 'INVALID_DELIVERY_METHOD'; end if;$q$;
  if position(v_old in v_def) = 0 then raise exception 'Step 53: create_order ไม่พบจุด ก (วิธีรับ)'; end if;
  v_def := replace(v_def, v_old,
    $q$if v_delivery not in ('ship', 'pickup', 'rider') then raise exception 'INVALID_DELIVERY_METHOD'; end if;$q$);

  -- ข) ไรเดอร์ต้องมีที่อยู่
  v_old := $q$    if v_delivery = 'ship' and ($q$;
  if position(v_old in v_def) = 0 then raise exception 'Step 53: create_order ไม่พบจุด ข (ที่อยู่)'; end if;
  v_def := replace(v_def, v_old, $q$    if v_delivery in ('ship', 'rider') and ($q$);

  -- ค) ไรเดอร์: ตรวจเปิด/พื้นที่ · ค่าส่ง 0 · ไม่มีขนส่ง
  v_old := '    if v_delivery = ''pickup'' then' || v_ln
        || '      v_shipping := 0;' || v_ln
        || '      v_carrier  := null;' || v_ln
        || '    else';
  if position(v_old in v_def) = 0 then raise exception 'Step 53: create_order ไม่พบจุด ค (ค่าส่ง)'; end if;
  v_def := replace(v_def, v_old,
           '    if v_delivery = ''pickup'' then' || v_ln
        || '      v_shipping := 0;' || v_ln
        || '      v_carrier  := null;' || v_ln
        || '    elsif v_delivery = ''rider'' then' || v_ln
        || '      -- Step 53: ไรเดอร์เก็บค่าส่งปลายทาง ลูกค้าจ่ายไรเดอร์เอง' || v_ln
        || '      if not public.rider_enabled() then raise exception ''RIDER_DISABLED''; end if;' || v_ln
        || '      if not public.rider_area_ok(p_ship_province) then raise exception ''RIDER_OUT_OF_AREA''; end if;' || v_ln
        || '      v_shipping := 0;' || v_ln
        || '      v_carrier  := null;' || v_ln
        || '    else');

  -- ง) ขนส่งเลิกมี rider (Step 46)
  v_def := replace(v_def, $q$('ems', 'kerry', 'flash', 'jt', 'rider')$q$, $q$('ems', 'kerry', 'flash', 'jt')$q$);

  execute v_def;
end $$;


-- 10) ส่งของ: ไรเดอร์ไม่บังคับเลขพัสดุ --------------------------------------------------

-- คัดลอกจากที่รันจริง · Step 53: ออเดอร์ไรเดอร์เป็น shipped ได้โดยไม่มีเลขพัสดุ
create or replace function public.enforce_order_tracking()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.status = 'shipped' and old.status <> 'shipped' and coalesce(new.ship_tracking_no, '') = ''
     and new.delivery_method <> 'rider' then
    raise exception 'SHIP_TRACKING_REQUIRED';
  end if;
  if new.status = 'returned' and old.status <> 'returned' and coalesce(new.return_tracking_no, '') = '' then
    raise exception 'RETURN_TRACKING_REQUIRED';
  end if;
  return new;
end $function$;

-- ส่งของแบบไรเดอร์ (แทน admin_ship_order สำหรับออเดอร์ rider) · รูปแพ็ก + เช็กลิสต์เหมือนเดิม
create or replace function public.admin_ship_rider(
  p_order_id uuid,
  p_rider_app text,
  p_rider_ref text,
  p_checklist jsonb,
  p_image_paths text[],
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_order public.orders%rowtype;
  v_app   text := nullif(btrim(coalesce(p_rider_app, '')), '');
  v_ref   text := nullif(btrim(coalesce(p_rider_ref, '')), '');
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status <> 'paid' or v_order.delivery_method <> 'rider' then raise exception 'INVALID_TRANSITION'; end if;

  if char_length(coalesce(v_app, '')) > 50 or char_length(coalesce(v_ref, '')) > 500 then
    raise exception 'INVALID_RIDER_INFO';
  end if;
  if p_image_paths is null or cardinality(p_image_paths) < 1 then raise exception 'EVIDENCE_REQUIRED'; end if;
  if exists (select 1 from unnest(p_image_paths) p where p not like p_order_id::text || '/%' or p like '%..%') then
    raise exception 'INVALID_EVIDENCE_PATH';
  end if;
  if jsonb_typeof(coalesce(p_checklist, '[]'::jsonb)) <> 'array'
     or exists (select 1 from jsonb_array_elements(coalesce(p_checklist, '[]'::jsonb)) e
                where coalesce((e->>'checked')::boolean, false) = false) then
    raise exception 'CHECKLIST_INCOMPLETE';
  end if;

  insert into public.order_evidence (order_id, stage, image_paths, checklist, note, created_by)
  values (p_order_id, 'packing', p_image_paths, coalesce(p_checklist, '[]'::jsonb), p_note, auth.uid())
  on conflict (order_id, stage) do update
    set image_paths = excluded.image_paths, checklist = excluded.checklist,
        note = excluded.note, created_by = excluded.created_by, created_at = now();

  perform set_config('cosmate.status_reason', 'ส่งของ · ไรเดอร์' || coalesce(' · ' || v_app, ''), true);
  update public.orders
     set rider_app = v_app,
         rider_ref = v_ref,
         status    = 'shipped'
   where id = p_order_id;
end $function$;

revoke all on function public.admin_ship_rider(uuid, text, text, jsonb, text[], text) from public, anon;
grant execute on function public.admin_ship_rider(uuid, text, text, jsonb, text[], text) to authenticated;


-- 11) คืนของแบบไรเดอร์ ----------------------------------------------------------------

-- ลูกค้ากด "เรียกไรเดอร์คืนชุดแล้ว" พร้อมลิงก์/เลขอ้างอิง → เก็บใน return_tracking_no
-- trigger orders_return_tracking_advance เปลี่ยนเป็น returned และตั้ง return_submitted_at (หยุดนับวันคืนช้า)
create or replace function public.submit_rider_return(p_order_id uuid, p_ref text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_ref   text := btrim(coalesce(p_ref, ''));
  v_order public.orders%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if char_length(v_ref) < 4 or char_length(v_ref) > 500 then raise exception 'INVALID_RIDER_REF'; end if;

  select * into v_order from public.orders
   where id = p_order_id and user_id = auth.uid() for update;
  if not found or v_order.status <> 'active' then raise exception 'INVALID_TRANSITION'; end if;
  if not public.rider_area_ok(v_order.ship_province) then raise exception 'RIDER_RETURN_OUT_OF_AREA'; end if;

  update public.orders
     set return_carrier = 'rider', return_tracking_no = v_ref, return_submitted_at = now()
   where id = p_order_id;
end $function$;

revoke all on function public.submit_rider_return(uuid, text) from public, anon;
grant execute on function public.submit_rider_return(uuid, text) to authenticated;

-- ร้านรับคืน (คัดลอกจากที่รันจริง) · Step 53: วิธีคืน 'rider'
--   ลูกค้ากดยืนยันแล้ว = returned (มี return_submitted_at) · ไม่กด = active แล้วนับวันคืนช้าถึงตอนนี้เหมือน walk_in
create or replace function public.admin_receive_and_inspect(
  p_order_id uuid,
  p_image_paths text[],
  p_checklist jsonb default '[]'::jsonb,
  p_deductions jsonb default '[]'::jsonb,
  p_waive_late boolean default false,
  p_severity text default 'minor'::text,
  p_note text default null::text,
  p_return_method text default 'ship'::text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_order      public.orders%rowtype;
  v_fee_day    numeric;
  v_due        date;
  v_back_on    date;
  v_late_days  int := 0;
  v_late_fee   numeric := 0;
  v_damage_fee numeric := 0;
  v_deposit    numeric;
  v_refund     numeric;
  v_shoe_refund numeric := 0; -- ค่ารองเท้าที่หาไม่ได้ (Step 29)
  v_piece_refund numeric := 0; -- ค่าชิ้นที่หาของทดแทนไม่ได้ (Step 41)
  v_lost       boolean;
  v_broken     boolean;
  v_result     text;
  v_item       record;
  d            jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  -- Step 53: เพิ่ม rider
  if coalesce(p_return_method, '') not in ('ship', 'walk_in', 'rider') then raise exception 'INVALID_TRANSITION'; end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if jsonb_typeof(coalesce(p_deductions, '[]'::jsonb)) <> 'array' then raise exception 'INVALID_DEDUCTION'; end if;
  v_lost := exists (select 1 from jsonb_array_elements(coalesce(p_deductions, '[]'::jsonb)) e where e->>'type' = 'lost');

  -- active ที่มีเลขพัสดุคืนแล้ว = ออเดอร์เก่าก่อน Step 17 · active + walk_in = ลูกค้านำมาคืนที่ร้าน
  -- Step 53: active + rider = ไรเดอร์มาส่งถึงร้านโดยลูกค้าไม่ได้กดยืนยัน (นับวันคืนช้าถึงตอนนี้)
  -- active ที่ไม่มีเลขพัสดุคืน (และไม่ใช่ walk_in/rider) ปิดได้เฉพาะ "สูญหาย" และต้องเลยกำหนดคืนเกิน overdue_lost_days
  if not (v_order.status in ('returned', 'inspecting')
          or (v_order.status = 'active' and v_order.return_tracking_no is not null)
          or (v_order.status = 'active' and p_return_method in ('walk_in', 'rider'))) then
    if not (v_order.status = 'active' and v_lost) then
      raise exception 'RETURN_TRACKING_REQUIRED';
    end if;
    if (select max(end_date) from public.order_items where order_id = p_order_id)
         + coalesce((select (value #>> '{}')::int from public.app_settings where key = 'overdue_lost_days'), 7)
       >= (now() at time zone 'Asia/Bangkok')::date then
      raise exception 'NOT_OVERDUE_ENOUGH';
    end if;
  end if;

  -- รองเท้าที่ยังรอจัดหา: ต้องบอกก่อนว่าหาได้หรือไม่ ยอดคืนเงินขึ้นกับคำตอบนี้
  if exists (select 1 from public.order_items where order_id = p_order_id and shoe_sourcing_status = 'pending') then
    raise exception 'SHOE_SOURCING_PENDING';
  end if;
  if exists (select 1 from public.order_item_substitutes s join public.order_items oi on oi.id = s.order_item_id
             where oi.order_id = p_order_id and s.status = 'pending') then
    raise exception 'PIECE_SOURCING_PENDING';
  end if;

  if not v_lost and (p_image_paths is null or cardinality(p_image_paths) < 1) then
    raise exception 'EVIDENCE_REQUIRED';
  end if;
  if exists (select 1 from unnest(coalesce(p_image_paths, '{}')) p where p not like p_order_id::text || '/%' or p like '%..%') then
    raise exception 'INVALID_EVIDENCE_PATH';
  end if;
  if p_severity not in ('minor', 'major') then raise exception 'INVALID_DEDUCTION'; end if;

  for d in select * from jsonb_array_elements(coalesce(p_deductions, '[]'::jsonb)) loop
    if (d->>'type') is null or (d->>'type') not in ('damage', 'missing_part', 'special_cleaning', 'lost')
       or coalesce((d->>'amount')::numeric, -1) < 0
       or char_length(coalesce(d->>'note', '')) > 300 then
      raise exception 'INVALID_DEDUCTION';
    end if;
    if (d->>'order_item_id') is not null and not exists (
         select 1 from public.order_items where id = (d->>'order_item_id')::uuid and order_id = p_order_id) then
      raise exception 'INVALID_DEDUCTION';
    end if;
  end loop;

  v_deposit := v_order.deposit_total;
  v_broken := not v_lost and exists (
    select 1 from jsonb_array_elements(p_deductions) e where e->>'type' in ('damage', 'missing_part'));

  -- ค่าปรับคืนช้า: นับถึงวันที่ลูกค้ากรอกเลขพัสดุ/ยืนยันเรียกไรเดอร์ (walk_in และ rider ที่ไม่ได้ยืนยัน = วันนี้)
  select max(end_date) into v_due from public.order_items where order_id = p_order_id;
  v_back_on := (coalesce(v_order.return_submitted_at, now()) at time zone 'Asia/Bangkok')::date;
  v_late_days := greatest(0, v_back_on - v_due);
  select (value #>> '{}')::numeric into v_fee_day from public.app_settings where key = 'late_fee_per_day';
  if not v_lost and not coalesce(p_waive_late, false) then
    v_late_fee := least(v_late_days * coalesce(v_fee_day, 100), v_deposit);
  end if;

  if v_lost then
    v_damage_fee := v_deposit;
  else
    select coalesce(sum((e->>'amount')::numeric), 0) into v_damage_fee
    from jsonb_array_elements(p_deductions) e;
  end if;

  if v_late_fee + v_damage_fee > v_deposit then raise exception 'DEDUCTION_EXCEEDS_DEPOSIT'; end if;
  select coalesce(sum(shoe_sourcing_amount), 0) into v_shoe_refund
  from public.order_items where order_id = p_order_id and shoe_sourcing_status = 'refund';
  select coalesce(sum(s.amount), 0) into v_piece_refund
  from public.order_item_substitutes s join public.order_items oi on oi.id = s.order_item_id
  where oi.order_id = p_order_id and s.status = 'refund';
  v_refund := v_deposit - v_late_fee - v_damage_fee + v_shoe_refund + v_piece_refund;

  v_result := case when v_lost then 'lost'
                   when v_broken then case when p_severity = 'major' then 'major_damage' else 'minor_damage' end
                   else 'no_damage' end;

  if p_image_paths is not null and cardinality(p_image_paths) > 0 then
    insert into public.order_evidence (order_id, stage, image_paths, checklist, note, created_by)
    values (p_order_id, 'return_received', p_image_paths, coalesce(p_checklist, '[]'::jsonb), p_note, auth.uid())
    on conflict (order_id, stage) do update
      set image_paths = excluded.image_paths, checklist = excluded.checklist,
          note = excluded.note, created_by = excluded.created_by, created_at = now();
  end if;

  delete from public.order_deductions where order_id = p_order_id;
  if v_late_fee > 0 then
    insert into public.order_deductions (order_id, type, amount, note, created_by)
    values (p_order_id, 'late_return', v_late_fee,
            'คืนช้า ' || v_late_days || ' วัน × ' || coalesce(v_fee_day, 100)::int || ' บาท', auth.uid());
  end if;
  if v_lost then
    insert into public.order_deductions (order_id, order_item_id, type, amount, note, created_by)
    select p_order_id, nullif(e->>'order_item_id', '')::uuid, 'lost', v_deposit,
           coalesce(nullif(e->>'note', ''), 'ไม่ได้รับชุดคืน'), auth.uid()
    from jsonb_array_elements(p_deductions) e where e->>'type' = 'lost' limit 1;
  else
    insert into public.order_deductions (order_id, order_item_id, type, amount, note, created_by)
    select p_order_id, nullif(e->>'order_item_id', '')::uuid, e->>'type', (e->>'amount')::numeric,
           nullif(e->>'note', ''), auth.uid()
    from jsonb_array_elements(p_deductions) e;
  end if;

  perform set_config('cosmate.status_reason',
    'ตรวจคืน · ' || v_result
    || case when v_lost then ''
            when p_return_method = 'walk_in' then ' · นำมาคืนที่ร้าน'
            when p_return_method = 'rider' then ' · คืนทางไรเดอร์' -- Step 53
            else '' end
    || ' · หัก ' || (v_late_fee + v_damage_fee)::int || ' บาท'
    || case when v_shoe_refund > 0 then ' · คืนค่ารองเท้า ' || v_shoe_refund::int || ' บาท' else '' end
    || case when v_piece_refund > 0 then ' · คืนค่าชิ้นที่หาของแทนไม่ได้ ' || v_piece_refund::int || ' บาท' else '' end, true);
  update public.orders set
    inspection_result = v_result,
    late_fee          = v_late_fee,
    damage_fee        = v_damage_fee,
    refund_amount     = v_refund,
    refund_status     = case when v_refund > 0 then 'pending' else null end,
    return_method     = case when v_lost then null else p_return_method end,
    status            = 'completed'
  where id = p_order_id;

  if v_lost or v_broken then
    for v_item in
      select distinct oi.product_item_id
      from public.order_items oi
      where oi.order_id = p_order_id
        and oi.product_item_id is not null
        and (
          not exists (select 1 from jsonb_array_elements(p_deductions) e
                      where e->>'type' in ('damage', 'missing_part', 'lost') and nullif(e->>'order_item_id', '') is not null)
          or exists (select 1 from jsonb_array_elements(p_deductions) e
                     where e->>'type' in ('damage', 'missing_part', 'lost') and nullif(e->>'order_item_id', '')::uuid = oi.id)
        )
    loop
      perform public.admin_set_item_condition(v_item.product_item_id, case when v_lost then 'retired' else 'damaged' end);
    end loop;
  end if;

  if v_lost then
    update public.profiles set trust_level = 'blacklisted' where id = v_order.user_id;
  end if;

  return jsonb_build_object(
    'late_days', v_late_days, 'late_fee', v_late_fee, 'damage_fee', v_damage_fee,
    'refund_amount', v_refund, 'shoe_refund', v_shoe_refund, 'piece_refund', v_piece_refund, 'inspection_result', v_result);
end $function$;


-- ตรวจผล: ทุกแถวต้องเป็น true
select
  not coalesce((select value ? 'rider' from public.app_settings where key = 'ship_carrier_fees'), false) as fees_no_rider,
  not exists (select 1 from pg_trigger where tgname = 'orders_rider_bangkok_only')                         as step46_trigger_gone,
  public.rider_area_ok('กรุงเทพมหานคร') and public.rider_area_ok('จ.นนทบุรี')
    and not public.rider_area_ok('ชลบุรี')                                                                  as area_ok,
  public.earliest_start_date('rider') <= public.earliest_start_date('ship')                                as rider_not_later,
  (select bool_and(position('RIDER_OUT_OF_AREA' in pg_get_functiondef(p.oid)) > 0)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('create_booking', 'create_order'))                         as booking_checks_rider;
