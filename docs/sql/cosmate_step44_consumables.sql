-- =====================================================================
-- CosMate Step 44: ขายสินค้าสิ้นเปลือง (ซื้อขาด ไม่ต้องคืน ไม่มีมัดจำ)
-- ---------------------------------------------------------------------
-- นโยบายร้าน (ยืนยัน 11 ธ.ค. 2569 · รายละเอียดใน docs/consumables-plan.md)
--   · ซื้อพร้อมการเช่า หรือซื้ออย่างเดียวก็ได้ · คิดแค่ราคาสินค้า × จำนวน
--   · ของหมด = ซื้อไม่ได้ (ไม่มีหาของทดแทนแบบชิ้นเช่า)
--   · ค่าส่งคิดต่อออเดอร์เท่าเดิม · รีวิวได้หลังได้รับของ
--   · ยังไม่จ่าย / จ่ายแล้วยังไม่ส่ง แล้วยกเลิก = คืนสต็อก (และคืนเงินเต็มตามการยกเลิกเดิม)
--   · ได้รับแล้ว: ของผิด/เสีย/ขาด หรือเปลี่ยนใจแต่ยังไม่แกะซีล ภายใน 7 วัน → แอดมินคืนเงินรายบรรทัด (v1 ทำมือ)
--
-- ออกแบบให้ไม่ต้องแก้ฟังก์ชันเดิมที่ไม่มีไฟล์ใน repo (admin_update_order_status, confirm_payment,
-- admin_ship_order, confirm_received, cancel_my_order, ตัวหมดอายุออเดอร์):
--   · คืนสต็อกด้วย trigger ตอนสถานะออเดอร์เป็น cancelled / expired
--   · ออเดอร์ซื้ออย่างเดียว: trigger เปลี่ยน active → completed (ไม่มีขั้นใช้งาน/ส่งคืน)
--   · create_order() ครอบ create_booking() เดิม แล้วเพิ่มรายการซื้อในทรานแซกชันเดียวกัน
--
-- รันหลัง Step 43 · รันซ้ำได้
-- =====================================================================


-- 1) สินค้า ------------------------------------------------------------------

create table if not exists public.consumables (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) > 0),
  description text,
  category    text,                                   -- เช่น แต่งหน้า, วิก, คอนแทคเลนส์, อุปกรณ์
  image_urls  text[] not null default '{}',           -- ใช้ bucket product-images เดิม
  price       numeric not null check (price > 0),
  stock_qty   int not null default 0 check (stock_qty >= 0),
  status      text not null default 'active' check (status in ('active', 'hidden')),
  -- แสดงให้ลูกค้าเห็นว่าแกะแล้วคืนไม่ได้ (เครื่องสำอาง เลนส์ ของใช้ส่วนตัว)
  hygiene     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists consumables_active_idx on public.consumables (status) where status = 'active';

alter table public.consumables enable row level security;

drop policy if exists consumables_select on public.consumables;
create policy consumables_select on public.consumables
  for select to anon, authenticated
  using (status = 'active' or public.is_admin());

-- แอดมินเพิ่ม/แก้/ปรับสต็อกตรงจากหน้าเว็บ · ลูกค้าตัดสต็อกได้ผ่าน create_order() เท่านั้น
drop policy if exists consumables_admin_write on public.consumables;
create policy consumables_admin_write on public.consumables
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select on public.consumables to anon, authenticated;
grant insert, update, delete on public.consumables to authenticated;


-- 2) ออเดอร์ ------------------------------------------------------------------

alter table public.orders
  add column if not exists has_rental          boolean not null default true,  -- false = ซื้ออย่างเดียว
  add column if not exists goods_total         numeric not null default 0,
  -- คืนเงินค่าสินค้าหลังได้รับของ แยกจาก refund_amount (ซึ่ง admin_receive_and_inspect เขียนทับตอนตรวจคืน)
  add column if not exists goods_refund_amount numeric not null default 0,
  add column if not exists goods_refund_status text check (goods_refund_status in ('pending', 'transferred', 'failed')),
  add column if not exists goods_refunded_at   timestamptz;

-- รายการซื้อ · เก็บชื่อและราคา ณ ตอนซื้อ (แอดมินแก้/ลบสินค้าภายหลังได้ ประวัติออเดอร์ไม่เปลี่ยน)
create table if not exists public.order_purchases (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references public.orders(id) on delete cascade,
  consumable_id   uuid references public.consumables(id) on delete set null,
  name            text not null,
  image_url       text,
  unit_price      numeric not null check (unit_price >= 0),
  qty             int not null check (qty between 1 and 10),
  line_total      numeric generated always as (unit_price * qty) stored,
  restocked_qty   int not null default 0 check (restocked_qty >= 0),   -- คืนเข้าสต็อกแล้วกี่ชิ้น
  refunded_qty    int not null default 0 check (refunded_qty >= 0),    -- คืนเงินหลังได้รับของกี่ชิ้น
  refund_amount   numeric not null default 0,
  refund_reason   text,
  created_at      timestamptz not null default now(),
  check (restocked_qty <= qty and refunded_qty <= qty)
);

create index if not exists order_purchases_order_idx on public.order_purchases (order_id);
create index if not exists order_purchases_consumable_idx on public.order_purchases (consumable_id);

alter table public.order_purchases enable row level security;

drop policy if exists order_purchases_select on public.order_purchases;
create policy order_purchases_select on public.order_purchases
  for select to authenticated
  using (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );

grant select on public.order_purchases to authenticated;


-- 3) เพิ่มรายการซื้อลงออเดอร์ (ใช้ภายใน create_order เท่านั้น) ----------------------
--   ตัดสต็อกแบบ atomic: update ... where stock_qty >= qty · ไม่พอ = OUT_OF_STOCK:<id>

create or replace function public.add_order_purchases(p_order_id uuid, p_purchases jsonb)
returns numeric
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r       jsonb;
  v_id    uuid;
  v_qty   int;
  v_row   public.consumables%rowtype;
  v_total numeric := 0;
begin
  if jsonb_typeof(p_purchases) <> 'array' or jsonb_array_length(p_purchases) > 20 then
    raise exception 'INVALID_PURCHASES';
  end if;

  for r in select * from jsonb_array_elements(p_purchases) loop
    v_id := nullif(r ->> 'consumable_id', '')::uuid;
    if jsonb_typeof(r -> 'qty') <> 'number' then raise exception 'INVALID_PURCHASES'; end if;
    v_qty := (r ->> 'qty')::int;
    if v_id is null or v_qty is null or v_qty < 1 or v_qty > 10 then
      raise exception 'INVALID_PURCHASES';
    end if;

    update public.consumables
       set stock_qty = stock_qty - v_qty, updated_at = now()
     where id = v_id and status = 'active' and stock_qty >= v_qty
    returning * into v_row;
    if not found then
      raise exception 'OUT_OF_STOCK:%', v_id;
    end if;

    insert into public.order_purchases (order_id, consumable_id, name, image_url, unit_price, qty)
    values (p_order_id, v_id, v_row.name, v_row.image_urls[1], v_row.price, v_qty);

    v_total := v_total + v_row.price * v_qty;
  end loop;

  return v_total;
end $function$;

revoke all on function public.add_order_purchases(uuid, jsonb) from public, anon, authenticated;


-- 4) create_order: จุดเดียวที่หน้า checkout เรียก -----------------------------------
--   · มีรายการเช่า → เรียก create_booking() เดิม แล้วเพิ่มรายการซื้อ
--   · ไม่มีรายการเช่า → สร้างหัวออเดอร์ซื้ออย่างเดียว (ตรวจบัญชี/ที่อยู่/ขนส่ง/ออเดอร์ค้างแบบเดียวกับ create_booking)
--   ทุกอย่างอยู่ในทรานแซกชันเดียว ของหมดกลางทาง = ไม่มีออเดอร์และไม่มีการจองค้าง

create or replace function public.create_order(
  p_items jsonb,
  p_purchases jsonb,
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
  v_uid       uuid := auth.uid();
  v_profile   public.profiles%rowtype;
  v_items     jsonb := coalesce(p_items, '[]'::jsonb);
  v_purchases jsonb := coalesce(p_purchases, '[]'::jsonb);
  v_delivery  text := coalesce(p_delivery_method, 'ship');
  v_carrier   text := coalesce(nullif(p_ship_carrier, ''), 'ems');
  v_fees      jsonb := (select s.value from public.app_settings s where s.key = 'ship_carrier_fees');
  v_shipping  numeric := public.setting_int('shipping_flat_rate');
  v_max_pend  int := public.setting_int('max_pending_orders_per_user');
  v_res       jsonb;
  v_order_id  uuid;
  v_order_no  text;
  v_goods     numeric := 0;
  v_grand     numeric;
begin
  if jsonb_typeof(v_items) <> 'array' or jsonb_typeof(v_purchases) <> 'array' then
    raise exception 'INVALID_ITEMS';
  end if;
  if jsonb_array_length(v_items) = 0 and jsonb_array_length(v_purchases) = 0 then
    raise exception 'INVALID_ITEMS';
  end if;

  if jsonb_array_length(v_items) > 0 then
    -- ออเดอร์เช่า (+ ซื้อ): ใช้ตรรกะเดิมทั้งหมด
    v_res := public.create_booking(
      v_items, p_ship_name, p_ship_phone, p_ship_address, p_ship_subdistrict,
      p_ship_district, p_ship_province, p_ship_postal_code, p_note, p_delivery_method, p_ship_carrier);
    v_order_id := (v_res ->> 'order_id')::uuid;
    v_order_no := v_res ->> 'order_number';
  else
    -- ซื้ออย่างเดียว: ตรวจเหมือนหัวของ create_booking
    if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;

    select * into v_profile from public.profiles where id = v_uid;
    if not found or v_profile.status <> 'active' or v_profile.trust_level = 'blacklisted' then
      raise exception 'ACCOUNT_NOT_ALLOWED';
    end if;

    if v_delivery not in ('ship', 'pickup') then raise exception 'INVALID_DELIVERY_METHOD'; end if;
    if v_delivery = 'ship' and (
         coalesce(trim(p_ship_address), '') = ''
         or coalesce(trim(p_ship_province), '') = ''
         or coalesce(trim(p_ship_postal_code), '') = '') then
      raise exception 'INVALID_ADDRESS';
    end if;

    if v_delivery = 'pickup' then
      v_shipping := 0;
      v_carrier  := null;
    else
      if v_carrier not in ('ems', 'kerry', 'flash', 'jt')
         or (v_fees is not null and not (v_fees ? v_carrier)) then
        raise exception 'INVALID_CARRIER';
      end if;
      if v_fees is not null then v_shipping := (v_fees ->> v_carrier)::numeric; end if;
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
      ship_province, ship_postal_code, customer_note,
      has_rental, rental_total, deposit_total, laundry_total, shipping_fee
    ) values (
      v_order_no, v_uid, 'pending_payment', v_delivery, v_carrier,
      p_ship_name, p_ship_phone,
      case when v_delivery = 'pickup' then null else p_ship_address end,
      case when v_delivery = 'pickup' then null else p_ship_subdistrict end,
      case when v_delivery = 'pickup' then null else p_ship_district end,
      case when v_delivery = 'pickup' then null else p_ship_province end,
      case when v_delivery = 'pickup' then null else p_ship_postal_code end,
      p_note,
      false, 0, 0, 0, v_shipping
    ) returning id into v_order_id;
  end if;

  if jsonb_array_length(v_purchases) > 0 then
    v_goods := public.add_order_purchases(v_order_id, v_purchases);
  end if;

  update public.orders
     set goods_total = v_goods,
         grand_total = coalesce(rental_total, 0) + coalesce(deposit_total, 0)
                     + coalesce(laundry_total, 0) + coalesce(shipping_fee, 0) + v_goods
   where id = v_order_id
  returning grand_total into v_grand;

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_no,
    'grand_total', v_grand,
    'status', 'pending_payment'
  );
end $function$;

revoke all on function public.create_order(jsonb, jsonb, text, text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.create_order(jsonb, jsonb, text, text, text, text, text, text, text, text, text, text) to authenticated;


-- 5) สถานะออเดอร์: คืนสต็อก + ข้ามขั้นใช้งาน/ส่งคืนของออเดอร์ซื้ออย่างเดียว --------------

-- ก่อนบันทึก: ออเดอร์ซื้ออย่างเดียวได้รับของแล้ว (active) = เสร็จสิ้น · ห้ามเข้าขั้นส่งคืน/ตรวจ
create or replace function public.orders_purchase_flow()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.has_rental = false and new.status is distinct from old.status then
    if new.status = 'active' then
      new.status := 'completed';
    elsif new.status in ('returned', 'inspecting') then
      raise exception 'PURCHASE_ORDER_NO_RETURN';
    end if;
  end if;
  return new;
end $function$;

drop trigger if exists orders_purchase_flow on public.orders;
create trigger orders_purchase_flow
  before update of status on public.orders
  for each row execute function public.orders_purchase_flow();

-- หลังบันทึก: ยกเลิก/หมดอายุ → คืนสต็อกส่วนที่ยังไม่ได้คืน
--   ยกเลิกได้เฉพาะก่อนจัดส่ง (ADMIN_ACTIONS) ของจึงยังอยู่ที่ร้าน
create or replace function public.orders_restock_purchases()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r record;
begin
  if new.status in ('cancelled', 'expired') and old.status not in ('cancelled', 'expired') then
    for r in
      select p.id, p.consumable_id, p.qty - p.restocked_qty as back
      from public.order_purchases p
      where p.order_id = new.id and p.qty > p.restocked_qty
      for update
    loop
      if r.consumable_id is not null then
        update public.consumables
           set stock_qty = stock_qty + r.back, updated_at = now()
         where id = r.consumable_id;
      end if;
      update public.order_purchases set restocked_qty = qty where id = r.id;
    end loop;
  end if;
  return null;
end $function$;

drop trigger if exists orders_restock_purchases on public.orders;
create trigger orders_restock_purchases
  after update of status on public.orders
  for each row execute function public.orders_restock_purchases();


-- 6) คืนเงินค่าสินค้าหลังได้รับของ (แอดมินทำมือ v1) ----------------------------------
--   p_restock = true เมื่อของคืนมาสภาพยังไม่แกะซีล ขายต่อได้
--   ยอดเข้า goods_refund_amount และขึ้นคิว "รอโอนเงินคืน" ผ่าน goods_refund_status = 'pending'

create or replace function public.admin_refund_purchase(
  p_purchase_id uuid,
  p_qty int,
  p_reason text,
  p_restock boolean default false
)
returns numeric
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_line   public.order_purchases%rowtype;
  v_status text;
  v_amount numeric;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;

  select * into v_line from public.order_purchases where id = p_purchase_id for update;
  if not found then raise exception 'PURCHASE_NOT_FOUND'; end if;

  select o.status into v_status from public.orders o where o.id = v_line.order_id for update;
  -- ยังไม่ได้รับของ → ใช้การยกเลิกออเดอร์แทน · ยกเลิกแล้วคืนเงินทั้งก้อนอยู่แล้ว
  if v_status not in ('shipped', 'active', 'returned', 'inspecting', 'completed') then
    raise exception 'INVALID_TRANSITION';
  end if;

  if p_qty is null or p_qty < 1 or p_qty > v_line.qty - v_line.refunded_qty then
    raise exception 'INVALID_QTY';
  end if;

  v_amount := v_line.unit_price * p_qty;

  update public.order_purchases
     set refunded_qty  = refunded_qty + p_qty,
         refund_amount = refund_amount + v_amount,
         refund_reason = trim(p_reason),
         restocked_qty = case when p_restock then restocked_qty + p_qty else restocked_qty end
   where id = p_purchase_id;

  if p_restock and v_line.consumable_id is not null then
    update public.consumables set stock_qty = stock_qty + p_qty, updated_at = now()
     where id = v_line.consumable_id;
  end if;

  update public.orders
     set goods_refund_amount = goods_refund_amount + v_amount,
         goods_refund_status = 'pending'
   where id = v_line.order_id;

  return v_amount;
end $function$;

revoke all on function public.admin_refund_purchase(uuid, int, text, boolean) from public, anon;
grant execute on function public.admin_refund_purchase(uuid, int, text, boolean) to authenticated;

create or replace function public.admin_mark_goods_refund(p_order_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_status not in ('transferred', 'failed') then raise exception 'INVALID_STATUS'; end if;
  update public.orders
     set goods_refund_status = p_status,
         goods_refunded_at   = case when p_status = 'transferred' then now() else goods_refunded_at end
   where id = p_order_id and goods_refund_status in ('pending', 'failed');
  if not found then raise exception 'INVALID_TRANSITION'; end if;
end $function$;

revoke all on function public.admin_mark_goods_refund(uuid, text) from public, anon;
grant execute on function public.admin_mark_goods_refund(uuid, text) to authenticated;


-- 7) รีวิวสินค้า ----------------------------------------------------------------
--   แยกจาก product_reviews (ผูกกับ order_items ของชุดเช่า) · หนึ่งบรรทัดซื้อ = หนึ่งรีวิว

create table if not exists public.consumable_reviews (
  id            uuid primary key default gen_random_uuid(),
  purchase_id   uuid not null unique references public.order_purchases(id) on delete cascade,
  consumable_id uuid not null references public.consumables(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  rating        int not null check (rating between 1 and 5),
  comment       text check (comment is null or char_length(comment) <= 1000),
  image_urls    text[] not null default '{}' check (cardinality(image_urls) <= 3),
  reviewer_name text not null,   -- ชื่อที่แสดง ณ ตอนรีวิว (แบบเดียวกับ product_reviews)
  created_at    timestamptz not null default now()
);

-- ไฟล์ร่างแรกสร้างตารางนี้ด้วยคอลัมน์ anonymous และรูปได้ 5 รูป · รันซ้ำแล้วให้ตรงกับฉบับนี้
alter table public.consumable_reviews add column if not exists reviewer_name text;
update public.consumable_reviews set reviewer_name = 'ลูกค้า CosMate' where reviewer_name is null;
alter table public.consumable_reviews alter column reviewer_name set not null;
alter table public.consumable_reviews drop column if exists anonymous;
alter table public.consumable_reviews drop constraint if exists consumable_reviews_image_urls_check;
alter table public.consumable_reviews add constraint consumable_reviews_image_urls_check check (cardinality(image_urls) <= 3);

create index if not exists consumable_reviews_product_idx on public.consumable_reviews (consumable_id, created_at desc);

alter table public.consumable_reviews enable row level security;

drop policy if exists consumable_reviews_select on public.consumable_reviews;
create policy consumable_reviews_select on public.consumable_reviews
  for select to anon, authenticated using (true);

grant select on public.consumable_reviews to anon, authenticated;

create or replace view public.consumable_rating_summary
with (security_invoker = true) as
  select consumable_id, count(*)::int as review_count, round(avg(rating)::numeric, 2) as avg_rating
  from public.consumable_reviews
  group by consumable_id;

grant select on public.consumable_rating_summary to anon, authenticated;

-- รีวิวได้เมื่อได้รับของแล้ว (ออเดอร์ถึง active ขึ้นไป · ซื้ออย่างเดียวจะเป็น completed) และยังไม่ได้คืนเงินทั้งบรรทัด
-- ตรวจข้อมูลและรหัสข้อผิดพลาดแบบเดียวกับ submit_review เดิม หน้าเว็บจึงใช้ข้อความ error ชุดเดิมได้
--   · รูปสูงสุด 3 รูป ต้องเป็นไฟล์ของลูกค้าคนนี้ใน bucket review-images (กันแปะลิงก์รูปจากที่อื่น)
--   · ชื่อที่แสดง: ไม่ระบุตัวตน/ไม่มีชื่อ = "ลูกค้า CosMate" · ไม่งั้น "ชื่อ น."
drop function if exists public.submit_consumable_review(uuid, int, text, text[], boolean);
create or replace function public.submit_consumable_review(
  p_purchase_id uuid,
  p_rating int,
  p_comment text default null,
  p_image_urls text[] default '{}',
  p_anonymous boolean default false
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid     uuid := auth.uid();
  v_line    public.order_purchases%rowtype;
  v_status  text;
  v_profile public.profiles%rowtype;
  v_name    text;
  v_comment text := nullif(trim(coalesce(p_comment, '')), '');
  v_images  text[] := coalesce(p_image_urls, '{}');
  v_url     text;
  v_id      uuid;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;

  select o.status::text into v_status
  from public.order_purchases p
  join public.orders o on o.id = p.order_id
  where p.id = p_purchase_id and o.user_id = v_uid;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  select * into v_line from public.order_purchases where id = p_purchase_id;

  if v_status not in ('active', 'returned', 'inspecting', 'completed')
     or v_line.consumable_id is null
     or v_line.refunded_qty >= v_line.qty then
    raise exception 'REVIEW_NOT_ALLOWED';
  end if;

  if p_rating is null or p_rating not between 1 and 5
     or char_length(coalesce(v_comment, '')) > 1000
     or cardinality(v_images) > 3 then
    raise exception 'INVALID_REVIEW';
  end if;

  foreach v_url in array v_images loop
    if position('/storage/v1/object/public/review-images/' || v_uid::text || '/' in v_url) = 0 then
      raise exception 'INVALID_REVIEW';
    end if;
  end loop;

  select * into v_profile from public.profiles where id = v_uid;
  v_name := case
    when coalesce(p_anonymous, false) or coalesce(trim(v_profile.first_name), '') = '' then 'ลูกค้า CosMate'
    else trim(v_profile.first_name)
         || coalesce(' ' || nullif(left(trim(coalesce(v_profile.last_name, '')), 1), '') || '.', '')
  end;

  begin
    insert into public.consumable_reviews (purchase_id, consumable_id, user_id, rating, comment, image_urls, reviewer_name)
    values (p_purchase_id, v_line.consumable_id, v_uid, p_rating, v_comment, v_images, v_name)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'ALREADY_REVIEWED';
  end;

  return v_id;
end $function$;

revoke all on function public.submit_consumable_review(uuid, int, text, text[], boolean) from public, anon;
grant execute on function public.submit_consumable_review(uuid, int, text, text[], boolean) to authenticated;


-- 8) auto_advance_orders (คัดลอกจากฐานข้อมูลจริง 11 ธ.ค. 2569) ส่วนที่เปลี่ยน --------------
--   · ออเดอร์ซื้ออย่างเดียวไม่มีวันใส่ ข้อ "ถึงวันใช้งาน" จึงไม่เคยเลื่อนให้
--     → ส่งไปครบ 7 วันแล้วลูกค้ายังไม่กดรับ ถือว่าได้รับ (active → trigger เปลี่ยนเป็น completed)
--     นับจากเวลาเปลี่ยนเป็น shipped ใน order_status_history
--   ฟังก์ชันนี้ต้องมีตัวเรียกทุกนาที (pg_cron) ไม่งั้นออเดอร์ค้างจ่ายไม่หมดอายุ ดูข้อ 9

create or replace function public.auto_advance_orders()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_today    date := (now() at time zone 'Asia/Bangkok')::date;
  v_expired  int;
  v_active   int;
  v_overdue  int;
  v_received int;
begin
  -- เลยเวลาชำระ → expired (trigger เดิมปลดล็อกชุด · Step 44 คืนสต็อกสินค้า)
  perform set_config('cosmate.status_reason', 'เลยเวลาชำระ', true);
  update public.orders set status = 'expired'
   where status = 'pending_payment' and payment_expires_at < now();
  get diagnostics v_expired = row_count;

  -- ส่งแล้วแต่ลูกค้าไม่กดรับ → ถึงวันใช้งานถือว่าได้รับ
  perform set_config('cosmate.status_reason', 'ถึงวันใช้งาน', true);
  update public.orders o set status = 'active', received_at = coalesce(o.received_at, now())
   where o.status = 'shipped'
     and (select min(start_date) from public.order_items where order_id = o.id) <= v_today;
  get diagnostics v_active = row_count;

  -- ซื้ออย่างเดียว: ส่งครบ 7 วันแล้วลูกค้าไม่กดรับ → ถือว่าได้รับ (Step 44)
  perform set_config('cosmate.status_reason', 'ส่งครบ 7 วัน ถือว่าได้รับสินค้าแล้ว', true);
  update public.orders o set status = 'active', received_at = coalesce(o.received_at, now())
   where o.status = 'shipped'
     and o.has_rental = false
     and (select max(h.changed_at) from public.order_status_history h
           where h.order_id = o.id and h.to_status = 'shipped') < now() - interval '7 days';
  get diagnostics v_received = row_count;

  -- เลยกำหนดคืนแต่ยังไม่มีเลขพัสดุคืน → ติดธง (ไม่ใช่สถานะใหม่)
  update public.orders o set overdue_flagged_at = now()
   where o.status = 'active'
     and o.return_tracking_no is null
     and o.overdue_flagged_at is null
     and (select max(end_date) from public.order_items where order_id = o.id) < v_today;
  get diagnostics v_overdue = row_count;

  perform set_config('cosmate.status_reason', '', true);
  return jsonb_build_object('expired', v_expired, 'activated', v_active,
                            'purchase_received', v_received, 'overdue_flagged', v_overdue);
end $function$;


-- 9) ตั้งเวลาเรียก auto_advance_orders ทุกนาที ---------------------------------------
--   ณ 11 ธ.ค. 2569 ฐานข้อมูลยังไม่ได้เปิด pg_cron → ออเดอร์ค้างจ่ายไม่เคยหมดอายุ (ปัญหาเดิม ไม่ใช่ของ Step 44)
--   เปิดที่ Supabase Dashboard → Database → Extensions → pg_cron แล้วรันไฟล์นี้ซ้ำ

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'cosmate-auto-advance';
    perform cron.schedule('cosmate-auto-advance', '* * * * *', 'select public.auto_advance_orders()');
  else
    raise notice 'ไม่มี pg_cron: ออเดอร์ค้างจ่ายจะไม่หมดอายุ และออเดอร์ที่ส่งแล้วจะไม่เลื่อนสถานะเอง';
  end if;
end $$;


-- 10) แอดมินปรับสต็อกแบบบวก/ลบ ------------------------------------------------------
--   ห้ามเขียนทับ stock_qty ตรง ๆ จากหน้าเว็บ: ถ้ามีลูกค้าซื้อระหว่างแอดมินเปิดฟอร์ม ยอดที่ตัดไปจะหาย
--   ลดเกินที่มี = INSUFFICIENT_STOCK · คืนยอดคงเหลือใหม่

create or replace function public.admin_adjust_consumable_stock(p_id uuid, p_delta int)
returns int
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_qty int;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 10000 then raise exception 'INVALID_QTY'; end if;

  update public.consumables
     set stock_qty = stock_qty + p_delta, updated_at = now()
   where id = p_id and stock_qty + p_delta >= 0
  returning stock_qty into v_qty;
  if not found then
    if exists (select 1 from public.consumables where id = p_id) then raise exception 'INSUFFICIENT_STOCK'; end if;
    raise exception 'NOT_FOUND';
  end if;
  return v_qty;
end $function$;

revoke all on function public.admin_adjust_consumable_stock(uuid, int) from public, anon;
grant execute on function public.admin_adjust_consumable_stock(uuid, int) to authenticated;

-- ยอดขายของแต่ละสินค้า (ไม่นับออเดอร์ที่ยกเลิก/หมดอายุ) ใช้ในหน้าคลังสินค้า และตัดสินว่าลบได้ไหม
create or replace function public.admin_consumable_sales()
returns table (consumable_id uuid, sold_qty bigint, order_count bigint)
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
  select p.consumable_id,
         coalesce(sum(p.qty - p.refunded_qty) filter (where o.status not in ('cancelled', 'expired')), 0)::bigint,
         count(distinct p.order_id)::bigint
  from public.order_purchases p
  join public.orders o on o.id = p.order_id
  where p.consumable_id is not null
  group by p.consumable_id;
end $function$;

revoke all on function public.admin_consumable_sales() from public, anon;
grant execute on function public.admin_consumable_sales() to authenticated;
