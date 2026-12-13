-- =====================================================================
-- CosMate Step 45: แนะนำพร็อพและสินค้าที่เข้าคู่กับชุด ("ซื้อคู่กัน")
-- ---------------------------------------------------------------------
-- เป็นข้อมูลสำหรับแสดงผลอย่างเดียว ไม่แตะราคา การจอง การตัดสต็อก หรือสถานะออเดอร์
--   · ลูกค้ากดเพิ่มจากส่วนแนะนำ = ใช้ตะกร้าเช่า/ตะกร้าสินค้าเดิม ฐานข้อมูลตรวจซ้ำตอน create_order เหมือนเดิม
--   · ลบชุด/พร็อพ/สินค้า → คู่ที่ผูกไว้หายตาม (on delete cascade)
--
-- ลำดับการเลือกในหน้าชุด (utils/customer/pairings.ts)
--   1. คู่ที่แอดมินผูกไว้ (product_pairings) ตามลำดับ display_order
--   2. ไม่ได้ผูกพร็อพไว้ → พร็อพหมวด props_shoes ที่ชื่อเรื่องหรือชื่อตัวละครตรงกับชุด
--   3. ไม่ได้ผูกสินค้าไว้ → สินค้าที่ติ๊ก "แนะนำกับทุกชุด" (consumables.recommend_all)
--
-- รันหลัง Step 44 · รันซ้ำได้
-- =====================================================================


-- 1) คู่ที่แอดมินผูกไว้ -------------------------------------------------------------
--   หนึ่งแถว = ชุดหนึ่งแนะนำของหนึ่งอย่าง (พร็อพเช่า หรือ สินค้าซื้อขาด อย่างใดอย่างหนึ่ง)

create table if not exists public.product_pairings (
  id                uuid primary key default gen_random_uuid(),
  product_id        uuid not null references public.products(id) on delete cascade,
  paired_product_id uuid references public.products(id) on delete cascade,
  consumable_id     uuid references public.consumables(id) on delete cascade,
  display_order     int not null default 0,
  created_at        timestamptz not null default now(),
  check (num_nonnulls(paired_product_id, consumable_id) = 1),
  check (paired_product_id is distinct from product_id)
);

-- null ไม่ชนกันใน unique จึงกันซ้ำได้ทั้งสองแบบในตารางเดียว
create unique index if not exists product_pairings_product_uniq
  on public.product_pairings (product_id, paired_product_id) where paired_product_id is not null;
create unique index if not exists product_pairings_consumable_uniq
  on public.product_pairings (product_id, consumable_id) where consumable_id is not null;
create index if not exists product_pairings_order_idx on public.product_pairings (product_id, display_order);

alter table public.product_pairings enable row level security;

-- อ่านได้ทุกคน · ของที่ถูกซ่อน/ปิดเช่า RLS ของ products/consumables กรองออกเองตอนดึงรายละเอียด
drop policy if exists product_pairings_select on public.product_pairings;
create policy product_pairings_select on public.product_pairings
  for select to anon, authenticated using (true);

grant select on public.product_pairings to anon, authenticated;


-- 2) สินค้าที่แนะนำกับทุกชุด (ใช้เมื่อแอดมินไม่ได้ผูกสินค้าให้ชุดนั้น) --------------------------

alter table public.consumables
  add column if not exists recommend_all boolean not null default false;


-- 3) แอดมินบันทึกคู่ของชุดหนึ่งทั้งชุด (แทนที่ของเดิม · ลำดับตามตำแหน่งใน array) -----------------

create or replace function public.admin_set_product_pairings(
  p_product_id uuid,
  p_product_ids uuid[],
  p_consumable_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_products    uuid[] := coalesce(p_product_ids, '{}');
  v_consumables uuid[] := coalesce(p_consumable_ids, '{}');
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if not exists (select 1 from public.products where id = p_product_id) then raise exception 'PRODUCT_NOT_FOUND'; end if;
  if cardinality(v_products) > 8 or cardinality(v_consumables) > 8 then raise exception 'TOO_MANY_PAIRINGS'; end if;
  if p_product_id = any (v_products) then raise exception 'SELF_PAIRING'; end if;

  delete from public.product_pairings where product_id = p_product_id;

  insert into public.product_pairings (product_id, paired_product_id, display_order)
  select p_product_id, x.id, min(x.ord)
  from unnest(v_products) with ordinality as x(id, ord)
  where x.id is not null
  group by x.id;

  insert into public.product_pairings (product_id, consumable_id, display_order)
  select p_product_id, x.id, min(x.ord)
  from unnest(v_consumables) with ordinality as x(id, ord)
  where x.id is not null
  group by x.id;
end $function$;

revoke all on function public.admin_set_product_pairings(uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.admin_set_product_pairings(uuid, uuid[], uuid[]) to authenticated;
