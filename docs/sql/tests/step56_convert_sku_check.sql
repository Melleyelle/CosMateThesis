-- =====================================================================
-- ตรวจผล Step 56: แปลงรหัสชุดเก่าเป็นรูปแบบใหม่ (อ่านอย่างเดียว ไม่แก้ข้อมูล)
-- รันหลังรัน Step 56
-- ผ่าน = เห็น NOTICE "STEP 56: ผ่านทุกกรณี" · ไม่ผ่าน = error บอกกรณีที่พัง
-- ชุดที่ Step 56 ข้าม (ไม่มีสี ฯลฯ) จะขึ้นเป็น NOTICE ให้รู้ ไม่นับว่าพัง
-- =====================================================================

do $$
declare
  v_left    int;
  v_max     int;
  v_seq     bigint;
  v_called  boolean;
  v_bad     text;
begin
  -- 1) ชุดที่ยังเป็นรหัสรูปแบบเดิม (ถูกข้าม)
  select count(*) into v_left from public.products where sku_prefix !~ '^(CP|FC|PS)-[0-9]{4,}-';
  if v_left > 0 then
    raise notice 'ยังมี % ชุดที่เป็นรหัสรูปแบบเดิม (ดูเหตุผลในผลลัพธ์ของ Step 56)', v_left;
  end if;

  -- 2) หมวดในรหัสตรงกับหมวดหมู่สินค้า
  select string_agg(sku_prefix, ', ') into v_bad
    from public.products
   where sku_prefix ~ '^(CP|FC|PS)-'
     and left(sku_prefix, 2) <> case costume_category::text
                                  when 'cosplay' then 'CP' when 'fancy' then 'FC' when 'props_shoes' then 'PS' end;
  if v_bad is not null then
    raise notice 'หมวดในรหัสไม่ตรงกับหมวดหมู่ปัจจุบัน (เปลี่ยนหมวดหลังออกรหัส — ไม่ผิด แต่ให้รู้ไว้): %', v_bad;
  end if;

  -- 3) เลขรันไม่ซ้ำกัน (หมวด/สีต่างกันก็ห้ามใช้เลขเดียวกัน)
  select string_agg(num, ', ') into v_bad from (
    select substring(sku_prefix from '^(?:CP|FC|PS)-([0-9]+)-') as num
      from public.products where sku_prefix ~ '^(CP|FC|PS)-[0-9]{4,}-'
     group by 1 having count(*) > 1
  ) d;
  if v_bad is not null then raise exception 'กรณี 3: เลขรันซ้ำกัน: %', v_bad; end if;

  -- 4) ตัวรันเลขอยู่ที่เลขสุดท้ายหรือเกินกว่า (ชุดใหม่จะไม่ชน)
  select max(substring(sku_prefix from '^(?:CP|FC|PS)-([0-9]+)-')::int) into v_max
    from public.products where sku_prefix ~ '^(CP|FC|PS)-[0-9]{4,}-';
  select last_value, is_called into v_seq, v_called from public.product_sku_seq;
  if v_max is not null and (not v_called or v_seq < v_max) then
    raise exception 'กรณี 4: ตัวรันเลขอยู่ที่ % แต่เลขในรหัสไปถึง % แล้ว — ชุดใหม่จะชน', v_seq, v_max;
  end if;

  -- 5) ชุดจริงของชุดที่แปลงแล้ว ขึ้นต้นด้วยรหัสอ้างอิงของชุดตัวเอง
  select string_agg(pi.item_code || ' (' || p.sku_prefix || ')', ', ') into v_bad
    from public.product_items pi
    join public.product_variants v on v.id = pi.variant_id
    join public.products p on p.id = v.product_id
   where p.sku_prefix ~ '^(CP|FC|PS)-[0-9]{4,}-'
     and pi.item_code not like p.sku_prefix || '-%';
  if v_bad is not null then
    raise notice 'ชุดจริงที่รหัสไม่ได้ขึ้นต้นด้วยรหัสอ้างอิง (เคยแก้มือ — ตรวจเอง): %', v_bad;
  end if;

  -- 6) รหัสชุดจริงไม่ซ้ำกันทั้งระบบ
  select string_agg(item_code, ', ') into v_bad from (
    select item_code from public.product_items group by item_code having count(*) > 1
  ) d;
  if v_bad is not null then raise exception 'กรณี 6: รหัสชุดจริงซ้ำกัน: %', v_bad; end if;

  raise notice 'STEP 56: ผ่านทุกกรณี';
end $$;
