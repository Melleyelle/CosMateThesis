-- =====================================================================
-- CosMate Step 41: ชิ้นส่วนไม่ว่างไม่ล็อกทั้งชุด — ร้านหาของทดแทนให้ (ขยายหลัก Step 29 จากรองเท้าไปทุกชิ้น)
-- ---------------------------------------------------------------------
-- นโยบายร้าน (ยืนยัน 9 ธ.ค. 2569): ของในชุดไม่ครบก็ยังปล่อยเช่า แล้วหาของมาทดแทน ร้านจะได้ไม่เสียโอกาส
--
--   · เช่าแยกชิ้นไม่ล็อกชุดจริงทั้งตัวอีกแล้ว · เช่าทั้งชุดยังกันกันเองด้วย no_double_booking เหมือนเดิม
--   · ใครจองก่อนได้ของจริง คนที่จองทีหลังได้ของทดแทน
--       - เช่าทั้งชุด ทับช่วงที่มีคนเช่าแยกชิ้นไว้ → จองได้ ชิ้นนั้นร้านหาของทดแทน
--       - เช่าแยกชิ้น ทับชิ้นเดียวกันของคนอื่น → ระบบหาตัวอื่นที่ชิ้นว่างก่อน ไม่มีจึงใช้ของทดแทน
--       - เช่าแยกชิ้น ไม่จองตัวที่มีคนเช่าทั้งชุดอยู่ (ชิ้นทั้งหมดไม่อยู่ที่ร้าน)
--   · ลูกค้าต้องติ๊กยอมรับก่อนจอง (รายการใน p_items ส่ง substitute: true) ไม่งั้น PIECES_NEED_SUBSTITUTE
--   · ชิ้นที่แอดมินติ๊ก "หาของแทนไม่ได้" (product_inclusions.no_substitute) ยังล็อกแบบเดิม
--   · หาของแทนไม่ได้ → คืนราคาเช่าแยกของชิ้นนั้น รวมเข้ายอดคืนเงินตอนตรวจรับคืน (เหมือนรองเท้า)
--   · แอดมินเขียนข้อความถึงลูกค้าได้ (customer_message) แสดงในหน้าออเดอร์ของลูกค้า · รองเท้าก็มีช่องนี้ด้วย
--
-- เทียบชิ้นด้วย id และชื่อ: update_costume เดิมลบชิ้นแล้วสร้างใหม่ทุกครั้งที่บันทึก id ใน order_items.pieces ของการจองเก่าจึงอาจไม่ตรง
-- ไฟล์นี้แก้ update_costume ให้แก้ชิ้นเดิมแทน (ข้อ 9) id จะไม่เปลี่ยนอีก
--
-- รันหลัง Step 40 · รันซ้ำได้
-- =====================================================================


-- 1) คอลัมน์และตาราง ------------------------------------------------------

alter table public.product_inclusions
  add column if not exists no_substitute boolean not null default false;

alter table public.order_items
  add column if not exists shoe_sourcing_message text;

-- ชิ้นที่ร้านต้องหาของทดแทนของแต่ละรายการเช่า
--   inclusion_id ไม่ทำ FK: แอดมินลบชิ้นออกจากชุดได้ แต่ประวัติออเดอร์ต้องอยู่ (เก็บชื่อไว้แสดงแทน)
create table if not exists public.order_item_substitutes (
  id               uuid primary key default gen_random_uuid(),
  order_item_id    uuid not null references public.order_items(id) on delete cascade,
  inclusion_id     uuid,
  piece_name       text not null,
  amount           numeric not null default 0, -- ยอดคืนถ้าหาไม่ได้
  status           text not null default 'pending' check (status in ('pending', 'sourced', 'refund')),
  note             text, -- โน้ตภายในร้าน
  customer_message text, -- ข้อความถึงลูกค้า
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists order_item_substitutes_line_idx on public.order_item_substitutes (order_item_id);
create index if not exists order_item_substitutes_pending_idx on public.order_item_substitutes (order_item_id) where status = 'pending';

alter table public.order_item_substitutes enable row level security;

-- ลูกค้าอ่านของออเดอร์ตัวเอง · แอดมินอ่านทั้งหมด · เขียนผ่าน RPC เท่านั้น
drop policy if exists order_item_substitutes_select on public.order_item_substitutes;
create policy order_item_substitutes_select on public.order_item_substitutes
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.order_items oi join public.orders o on o.id = oi.order_id
      where oi.id = order_item_id and o.user_id = auth.uid())
  );

grant select on public.order_item_substitutes to authenticated;


-- 2) เช่าทั้งชุด vs แยกชิ้น -------------------------------------------------
-- รายการเช่าทั้งชุด = pieces ว่าง (รวมรายการรองเท้าลูก) · immutable เพื่อใช้ใน constraint ได้

create or replace function public.line_is_full(p_pieces jsonb)
returns boolean
language sql
immutable
as $function$
  select coalesce(jsonb_array_length(case when jsonb_typeof(p_pieces) = 'array' then p_pieces end), 0) = 0;
$function$;

-- กันจองซ้อนเฉพาะเช่าทั้งชุด · แยกชิ้นตรวจทีละชิ้นใน create_booking (ล็อกแถว product_items)
alter table public.order_items drop constraint if exists no_double_booking;
alter table public.order_items
  add constraint no_double_booking
  exclude using gist (product_item_id with =, blocked_during with &&)
  where (is_blocking and public.line_is_full(pieces));


-- 3) ชิ้นที่ไม่ว่าง --------------------------------------------------------

-- ชิ้นที่ต้องใช้ของทดแทน ถ้าจองชุดจริงตัวนี้ในช่วงนี้
--   p_pieces = id ชิ้นที่จะเช่าแยก · null = เช่าทั้งชุด (ทุกชิ้นยกเว้นรองเท้าที่มากับชุด ซึ่งมีสต็อกของตัวเอง)
--   ชิ้นไม่ว่าง = มีรายการอื่นที่ยังล็อกอยู่ทับช่วงนี้: เช่าทั้งชุด = ทุกชิ้น · แยกชิ้น = ชิ้นในรายการนั้น (เทียบ id หรือชื่อ)
create or replace function public.unit_need(p_unit uuid, p_range daterange, p_pieces text[])
returns uuid[]
language sql
stable
security definer
set search_path to ''
as $function$
  with prod as (
    select pv.product_id
    from public.product_items pi
    join public.product_variants pv on pv.id = pi.variant_id
    where pi.id = p_unit
  ),
  lines as (
    select oi.pieces
    from public.order_items oi
    where oi.product_item_id = p_unit
      and oi.is_blocking
      and oi.blocked_during && p_range
  )
  select coalesce(array_agg(inc.id order by inc.display_order), '{}')
  from public.product_inclusions inc
  join prod on prod.product_id = inc.product_id
  where inc.shoe_product_id is null
    and (p_pieces is null or inc.id::text = any (p_pieces))
    and (
      exists (select 1 from lines where public.line_is_full(lines.pieces))
      or exists (
        select 1
        from lines
        cross join lateral jsonb_array_elements(
          case when jsonb_typeof(lines.pieces) = 'array' then lines.pieces else '[]'::jsonb end) e
        where e ->> 'id' = inc.id::text or e ->> 'name' = inc.name)
    );
$function$;

-- ชุดจริงที่ว่าง = ไม่มีคนเช่าทั้งชุดทับช่วงนี้ (คัดลอกจาก Step 25 เพิ่ม line_is_full)
create or replace function public.free_units(p_variant_id uuid, p_range daterange)
returns table (item_id uuid, price numeric, deposit numeric, phase text)
language sql
stable
security definer
set search_path to ''
as $function$
  select u.id, u.price, u.deposit, u.phase
  from (
    select pi.id, pi.item_code,
           public.unit_price(pi.id) as price,
           public.unit_deposit(pi.id) as deposit,
           public.unit_phase(pi.id) as phase
    from public.product_items pi
    where pi.variant_id = p_variant_id
      and pi.condition_status = 'available'
      and not exists (
        select 1 from public.order_items oi
        where oi.product_item_id = pi.id
          and oi.is_blocking
          and public.line_is_full(oi.pieces)
          and oi.blocked_during && p_range
      )
  ) u
  order by u.price, u.deposit, u.item_code;
$function$;

-- ตัวที่จองได้ พร้อมชิ้นที่ต้องใช้ของทดแทน · ตัดตัวที่ติดชิ้น "หาของแทนไม่ได้"
-- ตัวที่ไม่ต้องใช้ของทดแทนก่อน แล้วตามลำดับ free_units (ถูกสุดก่อน) · create_booking และ quote_lines ใช้ลำดับเดียวกัน
create or replace function public.unit_options(p_variant_id uuid, p_range daterange, p_pieces text[])
returns table (item_id uuid, price numeric, deposit numeric, phase text, need uuid[])
language sql
stable
security definer
set search_path to ''
as $function$
  select f.item_id, f.price, f.deposit, f.phase, n.need
  from public.free_units(p_variant_id, p_range) with ordinality as f(item_id, price, deposit, phase, ord)
  cross join lateral (select public.unit_need(f.item_id, p_range, p_pieces) as need) n
  where not exists (
    select 1 from public.product_inclusions inc where inc.id = any (n.need) and inc.no_substitute)
  order by cardinality(n.need) > 0, f.ord;
$function$;

revoke all on function public.unit_need(uuid, daterange, text[]) from public, anon, authenticated;
revoke all on function public.free_units(uuid, daterange) from public, anon, authenticated;
revoke all on function public.unit_options(uuid, daterange, text[]) from public, anon, authenticated;


-- 4) ปฏิทิน ----------------------------------------------------------------

-- วันเริ่มเช่าที่จองไม่ได้ (คัดลอกจาก Step 23) ส่วนที่เปลี่ยน:
--   ชุดจริงว่าง = ไม่มีคนเช่าทั้งชุดทับ และชิ้นที่ไม่ว่างไม่มีชิ้น "หาของแทนไม่ได้" (ดูแบบเช่าทั้งชุด)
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
  if p_delivery_method is null or p_delivery_method not in ('ship', 'pickup') then
    raise exception 'INVALID_DELIVERY_METHOD';
  end if;

  return query
  with cfg as (
    select case when p_delivery_method = 'pickup' then 0
                else public.setting_int('buffer_days_before') end as b,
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

-- วันที่ทุกตัวถูกจอง (พื้นเทาบนปฏิทิน · ดึงจากฐานข้อมูล 9 ธ.ค. 2569) เพิ่ม line_is_full: เช่าแยกชิ้นไม่ทำให้ชุดไม่ว่าง
create or replace function public.get_occupied_dates(p_variant_id uuid, p_days_ahead integer default 180)
returns setof date
language sql
stable
security definer
set search_path to ''
as $function$
  with cfg as (
    select (now() at time zone 'Asia/Bangkok')::date as today
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
    where pv.id = p_variant_id and p.status = 'active'
  )
  select (cfg.today + g)::date
  from cfg, generate_series(0, least(p_days_ahead, 365)) as g
  where exists (
      select 1 from public.product_items pi
      where pi.variant_id = p_variant_id and pi.condition_status = 'available'
    )
    and not exists (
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
            and oi.blocked_during @> (cfg.today + g)::date
        )
    );
$function$;

-- ตัวกรอง "วันที่ใช้ชุด" (คัดลอกจาก Step 31) เพิ่ม line_is_full
create or replace function public.get_fully_worn_dates(p_variant_ids uuid[], p_days_ahead integer default 120)
returns table (variant_id uuid, worn_date date)
language sql
stable
security definer
set search_path to ''
as $function$
  with cfg as (
    select (now() at time zone 'Asia/Bangkok')::date as today, least(p_days_ahead, 365) as days
  ),
  units as (
    select pi.id, pi.variant_id
    from public.product_items pi
    where pi.variant_id = any (p_variant_ids)
      and pi.condition_status = 'available'
  )
  select u.variant_id, cfg.today + g
  from cfg
  join units u on true
  join public.order_items oi on oi.product_item_id = u.id and oi.is_blocking and public.line_is_full(oi.pieces)
  cross join lateral generate_series(
    greatest(oi.start_date, cfg.today) - cfg.today,
    least(oi.end_date - 1, cfg.today + cfg.days) - cfg.today
  ) as g
  group by u.variant_id, cfg.today + g
  having count(distinct u.id) >= (select count(*) from units x where x.variant_id = u.variant_id);
$function$;

grant execute on function public.get_occupied_dates(uuid, integer) to anon, authenticated;
grant execute on function public.get_fully_worn_dates(uuid[], integer) to anon, authenticated;


-- 5) quote_lines (คัดลอกจาก Step 30) ส่วนที่เปลี่ยน: ใช้ unit_options · ผลลัพธ์เพิ่ม substitutes ----------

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
      -- ลำดับเดียวกับ create_booking: ตัวที่ไม่ต้องใช้ของทดแทนก่อน แล้วถูกสุด
      for v_unit in select * from public.unit_options(v_variant.id, v_range, v_ids) loop
        continue when exists (
          select 1 from jsonb_array_elements(v_taken) t
          where (t ->> 'item')::uuid = v_unit.item_id
            and daterange((t ->> 'from')::date, (t ->> 'to')::date, '[]') && v_range
        );
        v_taken := v_taken || jsonb_build_object('item', v_unit.item_id, 'from', lower(v_range), 'to', upper(v_range) - 1);
        -- substitutes = ชิ้นที่ไม่ว่างในวันนั้น ร้านจะหาของใกล้เคียงให้ (ลูกค้าต้องยอมรับก่อนจอง)
        v_line := jsonb_build_object('price', v_unit.price, 'deposit', v_unit.deposit, 'phase', v_unit.phase,
          'substitutes', coalesce((
            select jsonb_agg(jsonb_build_object('id', inc.id, 'name', inc.name) order by inc.display_order)
            from public.product_inclusions inc where inc.id = any (v_unit.need)), '[]'::jsonb));

        if v_ids is not null then
          v_pieces := public.pieces_rent(v_variant.product_id, v_unit.price, v_ids);
          v_line := v_line || jsonb_build_object('deposit', public.pieces_deposit(v_unit.deposit, v_pieces));
        end if;
        exit;
      end loop;
    end if;

    v_result := v_result || jsonb_build_array(coalesce(v_line, 'null'::jsonb));
  end loop;
  return v_result;
end $function$;

grant execute on function public.quote_lines(jsonb, text) to anon, authenticated;


-- 6) create_booking (คัดลอกจาก Step 34) ส่วนที่เปลี่ยน ------------------------
--   · เลือกตัวด้วย unit_options และล็อกแถว product_items ก่อนดูชิ้นที่ไม่ว่าง
--   · มีชิ้นต้องใช้ของทดแทน: ต้องมี substitute: true ในรายการ ไม่งั้น PIECES_NEED_SUBSTITUTE · จองได้ = บันทึกลง order_item_substitutes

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
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found or v_profile.status <> 'active' or v_profile.trust_level = 'blacklisted' then
    raise exception 'ACCOUNT_NOT_ALLOWED';
  end if;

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
    v_inserted := false;
    v_need_consent := false;
    for v_unit, v_unit_price, v_unit_deposit, v_unit_phase in
      select f.item_id, f.price, f.deposit, f.phase
      from public.unit_options(v_variant.id, v_range, case when v_is_pieces then v_piece_ids end) f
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
        v_item_deposit := public.pieces_deposit(v_unit_deposit, v_base_rental);
        v_round_weight := case when v_unit_price > 0 then round(least(v_base_rental / v_unit_price, 1), 2) else 1 end;
      else
        v_base_rental  := greatest(v_unit_price - v_shoe_cut, 0);
        v_item_deposit := v_unit_deposit;
        v_round_weight := 1;
      end if;
      v_extra_fee   := (v_days - 1) * v_day_rate;
      v_item_rental := v_base_rental + v_extra_fee;
      begin
        insert into public.order_items (
          order_id, variant_id, product_item_id,
          start_date, end_date, blocked_during,
          rental_price, deposit_amount, laundry_fee, pieces,
          rental_days, base_rental_price, extra_day_rate, extra_days_fee, round_no, price_phase, round_weight
        ) values (
          v_order_id, v_variant.id, v_unit,
          v_start, v_end, v_range,
          v_item_rental, v_item_deposit, v_item_laundry, v_piece_rows,
          v_days, v_base_rental, v_day_rate, v_extra_fee, public.unit_completed_rentals(v_unit) + 1, v_unit_phase, v_round_weight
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



-- 7) admin_receive_and_inspect (คัดลอกจาก Step 29) ส่วนที่เปลี่ยน ----------
--   · ยังมีชิ้นรอจัดหา = PIECE_SOURCING_PENDING · ยอดคืนรวมค่าชิ้นที่หาไม่ได้ (refund) · ผลลัพธ์เพิ่ม piece_refund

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
  if coalesce(p_return_method, '') not in ('ship', 'walk_in') then raise exception 'INVALID_TRANSITION'; end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if jsonb_typeof(coalesce(p_deductions, '[]'::jsonb)) <> 'array' then raise exception 'INVALID_DEDUCTION'; end if;
  v_lost := exists (select 1 from jsonb_array_elements(coalesce(p_deductions, '[]'::jsonb)) e where e->>'type' = 'lost');

  -- active ที่มีเลขพัสดุคืนแล้ว = ออเดอร์เก่าก่อน Step 17 · active + walk_in = ลูกค้านำมาคืนที่ร้าน
  -- active ที่ไม่มีเลขพัสดุคืน (และไม่ใช่ walk_in) ปิดได้เฉพาะ "สูญหาย" และต้องเลยกำหนดคืนเกิน overdue_lost_days
  if not (v_order.status in ('returned', 'inspecting')
          or (v_order.status = 'active' and v_order.return_tracking_no is not null)
          or (v_order.status = 'active' and p_return_method = 'walk_in')) then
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

  -- ค่าปรับคืนช้า: นับถึงวันที่ลูกค้ากรอกเลขพัสดุ (walk_in = วันนี้ที่นำมาคืน)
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
    'ตรวจคืน · ' || v_result || case when p_return_method = 'walk_in' and not v_lost then ' · นำมาคืนที่ร้าน' else '' end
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


-- 8) แอดมินปิดงานจัดหา ---------------------------------------------------------
--   sourced = หาได้แล้ว · refund = หาไม่ได้ คืนค่าชิ้น · pending = ย้อนกลับไปรอ
--   p_message = ข้อความถึงลูกค้า (แสดงในหน้าออเดอร์) · ว่าง = ไม่แสดง
--   ล็อกเมื่อออเดอร์จบแล้ว: ยอดคืนเงินคำนวณไปแล้วตอนตรวจรับคืน

create or replace function public.admin_set_piece_sourcing(p_id uuid, p_status text, p_note text default null, p_message text default null)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_status not in ('pending', 'sourced', 'refund') then raise exception 'PIECE_SOURCING_BAD_STATUS'; end if;
  if exists (
    select 1 from public.order_item_substitutes s
    join public.order_items oi on oi.id = s.order_item_id
    join public.orders o on o.id = oi.order_id
    where s.id = p_id and o.status::text in ('completed', 'cancelled', 'expired')) then
    raise exception 'PIECE_SOURCING_LOCKED';
  end if;

  update public.order_item_substitutes
     set status           = p_status,
         note             = nullif(left(btrim(coalesce(p_note, '')), 300), ''),
         customer_message = nullif(left(btrim(coalesce(p_message, '')), 300), ''),
         updated_at       = now()
   where id = p_id;
  if not found then raise exception 'PIECE_SOURCING_NOT_FOUND'; end if;
end $function$;

revoke all on function public.admin_set_piece_sourcing(uuid, text, text, text) from public, anon;
grant execute on function public.admin_set_piece_sourcing(uuid, text, text, text) to authenticated;

-- รองเท้า (คัดลอกจาก Step 29) เพิ่มข้อความถึงลูกค้า · ลบเวอร์ชัน 3 พารามิเตอร์ กันเรียกกำกวม
drop function if exists public.admin_set_shoe_sourcing(uuid, text, text);
create or replace function public.admin_set_shoe_sourcing(p_line_id uuid, p_status text, p_note text default null, p_message text default null)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_status not in ('pending', 'sourced', 'refund') then raise exception 'SHOE_SOURCING_BAD_STATUS'; end if;
  if exists (
    select 1 from public.order_items oi join public.orders o on o.id = oi.order_id
     where oi.id = p_line_id and o.status::text in ('completed', 'cancelled', 'expired')) then
    raise exception 'SHOE_SOURCING_LOCKED';
  end if;

  update public.order_items
     set shoe_sourcing_status  = p_status,
         shoe_sourcing_note    = nullif(left(btrim(coalesce(p_note, '')), 300), ''),
         shoe_sourcing_message = nullif(left(btrim(coalesce(p_message, '')), 300), '')
   where id = p_line_id
     and shoe_sourcing_status is not null;
  if not found then raise exception 'SHOE_SOURCING_NOT_FOUND'; end if;
end $function$;

revoke all on function public.admin_set_shoe_sourcing(uuid, text, text, text) from public, anon;
grant execute on function public.admin_set_shoe_sourcing(uuid, text, text, text) to authenticated;


-- 9) update_costume: แก้ชิ้นเดิมแทนการลบแล้วสร้างใหม่ ------------------------
-- คัดลอกจากฐานข้อมูล (ดึงด้วย pg_get_functiondef เมื่อ 9 ธ.ค. 2569) ส่วนที่เปลี่ยนคือข้อ 3 เท่านั้น
--   · ชิ้นที่ส่ง id เดิมมา = แก้แถวเดิม (id ไม่เปลี่ยน การจองที่อ้าง id ชิ้นยังตรง) · ไม่มี id / id ไม่ตรง = สร้างใหม่
--   · ล้างราคา/ระดับ/รองเท้า/หาของแทนไม่ได้ เหมือนตอนสร้างแถวใหม่ — admin_set_inclusion_prices ใส่กลับตามฟอร์มทันทีหลังจากนี้

create or replace function public.update_costume(p_product_id uuid, p_product jsonb, p_images jsonb default '[]'::jsonb, p_inclusions jsonb default '[]'::jsonb, p_variants jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_variant_id       uuid;
  v_item_id          uuid;
  v_variant          jsonb;
  v_item             jsonb;
  v_image            jsonb;
  v_inclusion        jsonb;
  v_inclusion_id     uuid;
  v_keep_variant_ids uuid[] := '{}';
  v_keep_item_ids    uuid[] := '{}';
  v_keep_inclusions  uuid[] := '{}';
begin
  if not public.is_admin() then
    raise exception 'NOT_ADMIN';
  end if;

  if not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'PRODUCT_NOT_FOUND';
  end if;

  if coalesce(trim(p_product->>'name'), '') = '' then
    raise exception 'NAME_REQUIRED';
  end if;
  if coalesce(trim(p_product->>'sku_prefix'), '') = '' then
    raise exception 'SKU_PREFIX_REQUIRED';
  end if;
  if jsonb_array_length(p_variants) < 1 then
    raise exception 'AT_LEAST_ONE_VARIANT';
  end if;

  -- 1) products
  update public.products set
    sku_prefix         = upper(trim(p_product->>'sku_prefix')),
    name               = trim(p_product->>'name'),
    character_name     = nullif(p_product->>'character_name', ''),
    series_name        = nullif(p_product->>'series_name', ''),
    franchise_type     = nullif(p_product->>'franchise_type', '')::public.franchise_type_t,
    costume_category   = coalesce((p_product->>'costume_category')::public.costume_category_t, 'cosplay'),
    gender_tag         = coalesce((p_product->>'gender_tag')::public.gender_tag_t, 'unisex'),
    color_tags         = coalesce(
      (select array_agg(x) from jsonb_array_elements_text(coalesce(p_product->'color_tags', '[]'::jsonb)) x),
      '{}'
    ),
    theme_tags         = coalesce(
      (select array_agg(x) from jsonb_array_elements_text(coalesce(p_product->'theme_tags', '[]'::jsonb)) x),
      '{}'
    ),
    crossplay_friendly = coalesce((p_product->>'crossplay_friendly')::boolean, false),
    is_group_set       = coalesce((p_product->>'is_group_set')::boolean, false),

    cover_image_url    = nullif(p_product->>'cover_image_url', '')
  where id = p_product_id;

  -- 2) product_images — แทนที่ทั้งหมด
  delete from public.product_images where product_id = p_product_id;
  for v_image in select * from jsonb_array_elements(p_images) loop
    insert into public.product_images (product_id, image_url, display_order)
    values (
      p_product_id,
      v_image->>'url',
      coalesce((v_image->>'display_order')::int, 0)
    );
  end loop;

  -- 3) product_inclusions — แก้แถวเดิมตาม id · ลบแถวที่ไม่ได้ส่งมา · ที่เหลือสร้างใหม่
  delete from public.product_inclusions pi
  where pi.product_id = p_product_id
    and not exists (
      select 1 from jsonb_array_elements(p_inclusions) x where x->>'id' = pi.id::text);

  for v_inclusion in select * from jsonb_array_elements(p_inclusions) loop
    v_inclusion_id := null;
    select pi.id into v_inclusion_id
    from public.product_inclusions pi
    where pi.product_id = p_product_id
      and pi.id::text = v_inclusion->>'id'
      and not (pi.id = any (v_keep_inclusions));

    if v_inclusion_id is not null then
      update public.product_inclusions set
        name            = v_inclusion->>'name',
        image_url       = nullif(v_inclusion->>'image_url', ''),
        display_order   = coalesce((v_inclusion->>'display_order')::int, 0),
        rental_price    = null,
        laundry_fee     = null,
        price_weight    = null,
        shoe_product_id = null,
        no_substitute   = false
      where id = v_inclusion_id;
    else
      insert into public.product_inclusions (product_id, name, image_url, display_order)
      values (
        p_product_id,
        v_inclusion->>'name',
        nullif(v_inclusion->>'image_url', ''),
        coalesce((v_inclusion->>'display_order')::int, 0)
      )
      returning id into v_inclusion_id;
    end if;
    v_keep_inclusions := array_append(v_keep_inclusions, v_inclusion_id);
  end loop;

  -- 4) product_variants + size_charts + product_items
  for v_variant in select * from jsonb_array_elements(p_variants) loop
    if nullif(v_variant->>'id', '') is not null then
      v_variant_id := (v_variant->>'id')::uuid;
      update public.product_variants set
        size                 = (v_variant->>'size')::public.size_enum,
        package_price        = (v_variant->>'package_price')::numeric,
        package_days         = (v_variant->>'package_days')::int,
        deposit_amount       = (v_variant->>'deposit_amount')::numeric,
        deposit_return_hours = coalesce((v_variant->>'deposit_return_hours')::int, 72),
        laundry_fee          = coalesce((v_variant->>'laundry_fee')::numeric, 0)
      where id = v_variant_id and product_id = p_product_id;
    else
      insert into public.product_variants (
        product_id, size, package_price, package_days,
        deposit_amount, deposit_return_hours, laundry_fee
      ) values (
        p_product_id,
        (v_variant->>'size')::public.size_enum,
        (v_variant->>'package_price')::numeric,
        (v_variant->>'package_days')::int,
        (v_variant->>'deposit_amount')::numeric,
        coalesce((v_variant->>'deposit_return_hours')::int, 72),
        coalesce((v_variant->>'laundry_fee')::numeric, 0)
      )
      returning id into v_variant_id;
    end if;

    v_keep_variant_ids := array_append(v_keep_variant_ids, v_variant_id);

    -- size_chart: ลบของเดิมของไซส์นี้แล้วใส่ใหม่ (variant_id เป็น PK อยู่แล้ว)
    delete from public.size_charts where variant_id = v_variant_id;
    if nullif(v_variant->>'chest_in', '') is not null
       or nullif(v_variant->>'waist_in', '') is not null
       or nullif(v_variant->>'hip_in', '') is not null
       or nullif(v_variant->>'length_in', '') is not null
       or nullif(v_variant->>'recommended_height_min', '') is not null
       or nullif(v_variant->>'recommended_height_max', '') is not null then
      insert into public.size_charts (
        variant_id, chest_in, waist_in, hip_in, length_in,
        recommended_height_min, recommended_height_max
      ) values (
        v_variant_id,
        nullif(v_variant->>'chest_in', '')::numeric,
        nullif(v_variant->>'waist_in', '')::numeric,
        nullif(v_variant->>'hip_in', '')::numeric,
        nullif(v_variant->>'length_in', '')::numeric,
        nullif(v_variant->>'recommended_height_min', '')::int,
        nullif(v_variant->>'recommended_height_max', '')::int
      );
    end if;

    -- product_items: id เดิม -> แก้รหัส, ไม่มี id -> insert ใหม่
    for v_item in select * from jsonb_array_elements(coalesce(v_variant->'items', '[]'::jsonb)) loop
      if nullif(v_item->>'id', '') is not null then
        v_item_id := (v_item->>'id')::uuid;
        update public.product_items
        set item_code = v_item->>'item_code'
        where id = v_item_id and variant_id = v_variant_id;
      else
        insert into public.product_items (variant_id, item_code)
        values (v_variant_id, v_item->>'item_code')
        returning id into v_item_id;
      end if;
      v_keep_item_ids := array_append(v_keep_item_ids, v_item_id);
    end loop;

    -- ลบตัวที่ถูกเอาออกไปของไซส์นี้ (จำนวนลดลง) — ถ้าเคยมีประวัติเช่า FK จะกันลบเอง
    delete from public.product_items
    where variant_id = v_variant_id
      and not (id = any(v_keep_item_ids));
  end loop;

  -- ลบไซส์เดิมที่ไม่ได้ส่งมาอีกแล้วทั้งไซส์ (cascade ลบ items/size_chart ของไซส์นั้นไปด้วย)
  delete from public.product_variants
  where product_id = p_product_id
    and not (id = any(v_keep_variant_ids));

  return jsonb_build_object('product_id', p_product_id);
end $function$;


-- 10) admin_set_inclusion_prices (คัดลอกจาก Step 30) เพิ่ม no_substitute ------------

create or replace function public.admin_set_inclusion_prices(p_product_id uuid, p_prices jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r      jsonb;
  v_shoe uuid;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  for r in select * from jsonb_array_elements(p_prices) loop
    v_shoe := nullif(r ->> 'shoe_product_id', '')::uuid;
    if v_shoe is not null then
      if v_shoe = p_product_id
         or not exists (select 1 from public.products where id = v_shoe and size_system = 'shoes') then
        raise exception 'INVALID_SHOE_PRODUCT';
      end if;
      -- ราคานี้ใช้ทั้งเช่าแยกชิ้น และหักออกตอนลูกค้าไม่รับรองเท้า จึงห้ามว่าง
      if nullif(r ->> 'price', '') is null then
        raise exception 'SHOE_PRICE_REQUIRED';
      end if;
    end if;

    update public.product_inclusions
       set rental_price    = nullif(r ->> 'price', '')::numeric,
           laundry_fee     = nullif(r ->> 'laundry_fee', '')::numeric,
           shoe_product_id = v_shoe,
           -- รองเท้าเป็นราคาตายตัวเสมอ เพราะเป็นส่วนลดตอนไม่รับรองเท้าด้วย
           price_weight    = case when v_shoe is null then nullif(r ->> 'price_weight', '')::smallint end,
           -- รองเท้ามีสต็อกของตัวเอง ไม่ใช้ค่านี้
           no_substitute   = v_shoe is null and coalesce((r ->> 'no_substitute')::boolean, false)
     where product_id = p_product_id
       and display_order = (r ->> 'display_order')::int;
  end loop;
end $function$;
