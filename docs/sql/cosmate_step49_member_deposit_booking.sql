-- =====================================================================
-- CosMate Step 49: มัดจำตามสถานะลูกค้า + create_booking
-- ---------------------------------------------------------------------
-- กติกา (ยืนยันกับเจ้าของร้าน 16 ธ.ค. 2569):
--   · ลูกค้าเห็นมัดจำเป็นตัวเลขเดียวเสมอ ระบบเลือกต่อรายการ:
--       ชุดจริงคืนทุนแล้ว (unit_recovered · Step 47)        → มัดจำปกติ
--       ยังไม่คืนทุน + ลูกค้า regular                        → มัดจำปกติ
--       ยังไม่คืนทุน + ลูกค้า new (ทุกค่าที่ไม่ใช่ regular · ไม่ล็อกอิน = new) → มัดจำสมาชิกใหม่
--         (products.deposit_new_member · ไม่ได้กรอก = มัดจำปกติ)
--   · เช่าแยกชิ้น (รวมกาชา): มัดจำแยกชิ้นเดิม + ส่วนต่างตามสัดส่วน
--       (มัดจำสมาชิกใหม่ − มัดจำปกติ) × (ค่าเช่าชิ้นที่เลือกรวม ÷ ค่าเช่าทั้งชุด) ปัดขึ้นเป็นบาท
--       เฉพาะเมื่อชิ้นมาจากชุดจริงที่ยังไม่คืนทุน และผู้เช่าเป็น new
--   · ลูกค้า new เช่าทั้งชุดได้ไม่เกิน new_member_max_sets รายการต่อออเดอร์ (เริ่ม 2) · ชิ้นแยก/กาชาไม่นับ
--   · ลูกค้า new: ไล่หาชุดว่างโดยเอาตัวที่คืนทุนแล้วก่อน แล้วตามลำดับเดิม (ไม่ต้องใช้ของทดแทนก่อน แล้วถูกสุด)
--   · ต้องมีชื่อ-นามสกุลในโปรไฟล์ก่อนจอง (ใช้เทียบชื่อผู้โอนใน Step 50) → NAME_REQUIRED
--   · order_items.deposit_kind บันทึกว่าใช้มัดจำแบบไหน (normal / new_member) ไว้ทำรายงาน
--     ยอดมัดจำจริงอยู่ใน deposit_amount ช่องเดิม ระบบคืนเงินเดิมทำงานตามปกติ
--
-- create_booking คัดลอกจากนิยามที่รันจริงในฐานข้อมูล (Step 41 + Step 46) ส่วนที่เปลี่ยนมีป้าย "Step 49"
-- quote_lines คัดลอกจาก Step 41 · variant_price_ranges คัดลอกจาก Step 25 (มัดจำตามลูกค้าที่ดูอยู่)
--
-- รันหลัง Step 48 · รันซ้ำได้
-- =====================================================================


-- 1) ค่าตั้งและคอลัมน์ ----------------------------------------------------------

insert into public.app_settings (key, value) values ('new_member_max_sets', '2'::jsonb)
on conflict (key) do nothing;

alter table public.order_items add column if not exists deposit_kind text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'order_items_deposit_kind_check') then
    alter table public.order_items
      add constraint order_items_deposit_kind_check check (deposit_kind is null or deposit_kind in ('normal', 'new_member'));
  end if;
end $$;


-- 2) ตัวช่วย ------------------------------------------------------------------

-- ลูกค้าประจำหรือไม่ · ไม่ล็อกอิน / new / watchlist / ค่าอื่น = ไม่ใช่
create or replace function public.customer_is_regular(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce((select p.trust_level::text = 'regular' from public.profiles p where p.id = p_user_id), false);
$function$;

-- ตัวเลือกชุดจริงตามลำดับที่จะจัดให้ (rank น้อย = ได้ก่อน)
-- new: ตัวที่คืนทุนแล้วก่อน แล้วตามลำดับของ unit_options · regular: ลำดับของ unit_options ตามเดิม
create or replace function public.member_unit_options(p_variant_id uuid, p_range daterange, p_pieces text[], p_is_new boolean)
returns table (item_id uuid, price numeric, deposit numeric, phase text, need uuid[], rank bigint)
language sql
stable
security definer
set search_path to ''
as $function$
  select f.item_id, f.price, f.deposit, f.phase, f.need,
         row_number() over (
           order by case when p_is_new and not public.unit_recovered(f.item_id) then 1 else 0 end, f.ord
         )
  from public.unit_options(p_variant_id, p_range, p_pieces) with ordinality as f(item_id, price, deposit, phase, need, ord);
$function$;

-- มัดจำของรายการหนึ่ง และแบบที่ใช้
--   p_unit_price   = ค่าเช่าทั้งชุดของตัวนี้ (unit_options.price)
--   p_unit_deposit = มัดจำปกติของตัวนี้ (unit_options.deposit = unit_deposit)
--   p_pieces_rent  = ค่าเช่าชิ้นที่เลือกรวม (null = เช่าทั้งชุด)
create or replace function public.line_deposit(
  p_item_id uuid, p_unit_price numeric, p_unit_deposit numeric, p_pieces_rent numeric, p_is_new boolean
)
returns table (deposit numeric, kind text)
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_new_member numeric;
  v_base       numeric;
begin
  v_base := case when p_pieces_rent is null then p_unit_deposit
                 else public.pieces_deposit(p_unit_deposit, p_pieces_rent) end;

  if not p_is_new or public.unit_recovered(p_item_id) then
    return query select v_base, 'normal'::text;
    return;
  end if;

  select p.deposit_new_member into v_new_member
  from public.product_items pi
  join public.product_variants pv on pv.id = pi.variant_id
  join public.products p on p.id = pv.product_id
  where pi.id = p_item_id;

  if v_new_member is null then
    return query select v_base, 'normal'::text;
    return;
  end if;

  if p_pieces_rent is null then
    return query select v_new_member, 'new_member'::text;
  else
    return query select greatest(
      v_base + case when coalesce(p_unit_price, 0) > 0
                    then ceil((v_new_member - p_unit_deposit) * least(p_pieces_rent / p_unit_price, 1))
                    else 0 end,
      0), 'new_member'::text;
  end if;
end $function$;

revoke all on function public.customer_is_regular(uuid) from public, anon, authenticated;
revoke all on function public.member_unit_options(uuid, daterange, text[], boolean) from public, anon, authenticated;
revoke all on function public.line_deposit(uuid, numeric, numeric, numeric, boolean) from public, anon, authenticated;


-- 3) create_booking ------------------------------------------------------------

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
  v_before   int  := public.setting_int('buffer_days_before');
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

  if v_delivery not in ('ship', 'pickup') then
    raise exception 'INVALID_DELIVERY_METHOD';
  end if;
  -- จัดส่งต้องมีที่อยู่ · รับเองไม่มีวันขนส่งและไม่มีค่าส่ง
  if v_delivery = 'ship' and (
       coalesce(trim(p_ship_address), '') = ''
       or coalesce(trim(p_ship_province), '') = ''
       or coalesce(trim(p_ship_postal_code), '') = '') then
    raise exception 'INVALID_ADDRESS';
  end if;
  if v_delivery = 'pickup' then
    v_before   := 0;
    v_shipping := 0;
    v_carrier  := null;
  else
    -- ขนส่งต้องเปิดอยู่ใน ship_carrier_fees · ไม่มีค่าตั้งนี้ = ใช้ shipping_flat_rate
    if v_carrier not in ('ems', 'kerry', 'flash', 'jt', 'rider')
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


-- 4) quote_lines (คัดลอกจาก Step 41) ส่วนที่เปลี่ยน: ลำดับตัวและมัดจำตามลูกค้าที่ดูอยู่ -----------
--    เพิ่ม deposit_kind (normal / new_member) และ recovered (ตัวที่จะได้คืนทุนแล้วหรือยัง) ให้หน้าเว็บ

create or replace function public.quote_lines(p_items jsonb, p_delivery_method text default 'ship')
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_before  int := case when p_delivery_method = 'pickup' then 0 else public.setting_int('buffer_days_before') end;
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

grant execute on function public.quote_lines(jsonb, text) to anon, authenticated;


-- 5) มัดจำก่อนเลือกวัน (คัดลอกจาก Step 25) ส่วนที่เปลี่ยน: มัดจำตามลูกค้าที่ดูอยู่ ----------------
--    regular → มัดจำปกติ · new / ไม่ล็อกอิน → ไซส์นี้มีตัวพร้อมเช่าที่คืนทุนแล้ว = มัดจำปกติ
--                                           ไม่มีเลย = มัดจำสมาชิกใหม่ (ไม่ได้กรอก = มัดจำปกติ)

create or replace function public.variant_price_ranges(p_variant_ids uuid[])
returns table (variant_id uuid, min_price numeric, max_price numeric, min_deposit numeric, max_deposit numeric)
language sql
stable
security definer
set search_path to ''
as $function$
  with me as (
    select not public.customer_is_regular(auth.uid()) as is_new
  ),
  u as (
    select pi.variant_id, public.unit_price(pi.id) as price, public.unit_deposit(pi.id) as deposit,
           public.unit_recovered(pi.id) as recovered, p.deposit_new_member
    from public.product_items pi
    join public.product_variants pv on pv.id = pi.variant_id
    join public.products p on p.id = pv.product_id
    where pi.variant_id = any (p_variant_ids)
      and pi.condition_status = 'available'
  ),
  g as (
    select u.variant_id, min(u.price) as min_price, max(u.price) as max_price,
           min(u.deposit) as min_deposit, max(u.deposit) as max_deposit,
           bool_or(u.recovered) as any_recovered, max(u.deposit_new_member) as deposit_new_member
    from u
    group by u.variant_id
  )
  select g.variant_id, g.min_price, g.max_price,
         case when (select is_new from me) and not g.any_recovered and g.deposit_new_member is not null
              then g.deposit_new_member else g.min_deposit end,
         case when (select is_new from me) and not g.any_recovered and g.deposit_new_member is not null
              then g.deposit_new_member else g.max_deposit end
  from g;
$function$;

grant execute on function public.variant_price_ranges(uuid[]) to anon, authenticated;


-- 6) ป้าย "ชุดใหม่" ในหน้ารายการ: แบบชุดที่ยังไม่มีตัวไหนคืนทุนเลย ---------------------------
--    นับเฉพาะตัวที่ยังใช้งาน (ไม่ปลดระวาง) · แบบที่ไม่มีชุดจริงไม่ได้ป้าย

create or replace function public.new_costume_ids(p_product_ids uuid[])
returns setof uuid
language sql
stable
security definer
set search_path to ''
as $function$
  select pv.product_id
  from public.product_items pi
  join public.product_variants pv on pv.id = pi.variant_id
  where pv.product_id = any (p_product_ids)
    and pi.condition_status <> 'retired'
  group by pv.product_id
  having not bool_or(public.unit_recovered(pi.id));
$function$;

revoke all on function public.new_costume_ids(uuid[]) from public;
grant execute on function public.new_costume_ids(uuid[]) to anon, authenticated;
