-- =====================================================================
-- ทดสอบ Step 47: ยอดเสี่ยงสุทธิ / คืนทุนแล้ว
-- รันทั้งไฟล์ใน SQL Editor หลังรัน Step 47 · ทุกอย่างอยู่ใน transaction แล้ว rollback ข้อมูลจริงไม่เปลี่ยน
-- ผ่าน = เห็น NOTICE "STEP 47: ผ่านทุกกรณี" · ไม่ผ่าน = error บอกกรณีที่พัง
-- =====================================================================

begin;

do $$
declare
  v_item   uuid;
  v_prod   uuid;
  v_income numeric;
  v_price  numeric;
  v_dep    numeric;
  v_bad    int;
begin
  -- 1) สูตรตรงกับการคำนวณมือ ทุกชุดจริงที่มีต้นทุน
  select count(*) into v_bad
  from public.product_items pi
  join public.product_variants pv on pv.id = pi.variant_id
  join public.products p on p.id = pv.product_id
  where p.cost_price is not null
    and public.unit_net_risk(pi.id) is distinct from
        p.cost_price - public.unit_rental_income(pi.id)
        - coalesce(public.unit_price(pi.id), 0) - coalesce(public.unit_deposit(pi.id), 0);
  if v_bad > 0 then raise exception 'กรณี 1: ยอดเสี่ยงไม่ตรงสูตร % ตัว', v_bad; end if;

  -- 2) ไม่มีต้นทุน → ยอดเสี่ยง null และยังไม่คืนทุน
  select count(*) into v_bad
  from public.product_items pi
  join public.product_variants pv on pv.id = pi.variant_id
  join public.products p on p.id = pv.product_id
  where p.cost_price is null
    and (public.unit_net_risk(pi.id) is not null or public.unit_recovered(pi.id));
  if v_bad > 0 then raise exception 'กรณี 2: ชุดไม่มีต้นทุนแต่ถูกนับว่าคืนทุน % ตัว', v_bad; end if;

  -- 3) สลับต้นทุนของชุดจริงตัวหนึ่ง แล้วดูขอบเขต ≤ 0
  select pi.id, pv.product_id into v_item, v_prod
  from public.product_items pi
  join public.product_variants pv on pv.id = pi.variant_id
  join public.products p on p.id = pv.product_id
  where p.price_normal is not null
  limit 1;

  if v_item is null then
    raise notice 'กรณี 3 ข้าม: ยังไม่มีชุดที่ตั้งค่าเช่าไว้';
  else
    v_income := public.unit_rental_income(v_item);
    v_price  := coalesce(public.unit_price(v_item), 0);
    v_dep    := coalesce(public.unit_deposit(v_item), 0);

    -- ต้นทุนเท่ากับ ค่าเช่าสะสม + ค่าเช่า + มัดจำ พอดี → ยอดเสี่ยง 0 = คืนทุนแล้ว
    update public.products set cost_price = v_income + v_price + v_dep where id = v_prod;
    if public.unit_net_risk(v_item) <> 0 or not public.unit_recovered(v_item) then
      raise exception 'กรณี 3a: ยอดเสี่ยง 0 ต้องถือว่าคืนทุนแล้ว (ได้ %)', public.unit_net_risk(v_item);
    end if;

    -- เกินไป 1 บาท → ยังไม่คืนทุน
    update public.products set cost_price = v_income + v_price + v_dep + 1 where id = v_prod;
    if public.unit_net_risk(v_item) <> 1 or public.unit_recovered(v_item) then
      raise exception 'กรณี 3b: ยอดเสี่ยง 1 ต้องยังไม่คืนทุน (ได้ %)', public.unit_net_risk(v_item);
    end if;

    -- ไม่มีต้นทุน
    update public.products set cost_price = null where id = v_prod;
    if public.unit_recovered(v_item) then
      raise exception 'กรณี 3c: ไม่มีต้นทุนต้องยังไม่คืนทุน';
    end if;
  end if;

  -- 4) ค่าตั้งครบ 4 ตัว
  select 4 - count(*) into v_bad from public.app_settings
  where key in ('rent_payback_target', 'rent_risk_margin', 'rent_round_to', 'payback_warn_rounds');
  if v_bad > 0 then raise exception 'กรณี 4: ค่าตั้งขาด % ตัว', v_bad; end if;

  raise notice 'STEP 47: ผ่านทุกกรณี';
end $$;

rollback;
