-- =====================================================================
-- ทดสอบ Step 49: create_booking + มัดจำตามสถานะลูกค้า + quote_lines / variant_price_ranges / ป้ายชุดใหม่
-- รันทั้งไฟล์ใน SQL Editor หลังรัน Step 49 · ทุกอย่างอยู่ใน transaction แล้ว rollback ข้อมูลจริงไม่เปลี่ยน
-- ผ่าน = เห็น NOTICE "STEP 49: ผ่านทุกกรณี" · ไม่ผ่าน = error บอกกรณีที่พัง
--
-- ใช้ข้อมูลจริงที่มีอยู่: ชุดที่เปิดเช่าซึ่งมีไซส์ที่มีชุดจริงพร้อมเช่าอย่างน้อย 2 ตัว + สมาชิก role user 1 คน
-- ทุกการจองถูกยกเลิกทันทีหลังอ่านผล (pg_temp.t49_try) จึงจองวันเดิมซ้ำได้
-- =====================================================================

begin;

-- จองแล้วอ่านผล แล้วย้อนการจองทิ้ง · คืน {ok, lines:[{item, deposit, kind, pieces}]} หรือ {ok:false, error}
create function pg_temp.t49_try(p_items jsonb, p_delivery text default 'pickup', p_carrier text default null,
                                p_address boolean default true)
returns jsonb
language plpgsql
as $$
declare
  v_res   jsonb;
  v_lines jsonb;
begin
  begin
    v_res := public.create_booking(
      p_items, 'ทดสอบ ระบบ', '0812345678',
      case when p_address then '1 ถนนทดสอบ' end, 'วังใหม่', 'ปทุมวัน',
      case when p_address then 'กรุงเทพมหานคร' end, case when p_address then '10330' end,
      'T49', p_delivery, p_carrier);
    select jsonb_agg(jsonb_build_object('item', oi.product_item_id, 'deposit', oi.deposit_amount,
                                        'kind', oi.deposit_kind, 'pieces', oi.pieces is not null))
      into v_lines
    from public.order_items oi
    where oi.order_id = (v_res ->> 'order_id')::uuid and oi.parent_item_id is null;
    raise exception 'T49_UNDO';
  exception when others then
    if sqlerrm = 'T49_UNDO' then
      return jsonb_build_object('ok', true, 'lines', v_lines);
    end if;
    return jsonb_build_object('ok', false, 'error', sqlerrm);
  end;
end $$;

-- วันแรกที่ไซส์นี้มีตัวว่าง (ตามมุมมองของลูกค้าที่ตั้งไว้ใน request.jwt.claims)
create function pg_temp.t49_date(p_variant uuid, p_delivery text default 'pickup', p_pieces jsonb default null)
returns date
language plpgsql
as $$
declare
  d date;
  q jsonb;
begin
  for i in 1..100 loop
    d := public.earliest_start_date(p_delivery) + i;
    q := public.quote_lines(jsonb_build_array(
           jsonb_build_object('variant_id', p_variant, 'start_date', d, 'rental_days', 1)
           || case when p_pieces is not null then jsonb_build_object('pieces', p_pieces) else '{}'::jsonb end),
         p_delivery);
    if q -> 0 <> 'null'::jsonb then return d; end if;
  end loop;
  return null;
end $$;

create function pg_temp.t49_line(p_variant uuid, p_date date, p_pieces jsonb default null)
returns jsonb
language sql
as $$
  select jsonb_build_object('variant_id', p_variant, 'start_date', p_date, 'rental_days', 1)
         || case when p_pieces is not null then jsonb_build_object('pieces', p_pieces) else '{}'::jsonb end;
$$;

do $$
declare
  v_uid     uuid;
  v_prod    uuid;
  v_var     uuid;
  v_first   uuid;  -- ตัวที่ได้ก่อนตามลำดับเดิม
  v_second  uuid;  -- ตัวถัดไป
  v_date    date;
  v_normal  numeric;
  v_r       jsonb;
  v_q       jsonb;
  v_order   uuid;
  v_inc     uuid;
  v_pvar    uuid;
  v_pprod   uuid;
  v_pdate   date;
  v_price   numeric;
  v_prent   numeric;
  v_expect  numeric;
  v_fee_key text;
  v_sdate   date;
begin
  -- ---------- เตรียมข้อมูล ----------
  -- ไฟล์ทดสอบเปลี่ยนสถานะสมาชิกระหว่างที่จำลองการล็อกอิน → ข้าม protect_profile_columns (เฉพาะ transaction นี้)
  perform set_config('cosmate.trusted_profile_write', 'on', true);
  select p.id into v_uid from public.profiles p where p.role = 'user' order by p.created_at limit 1;
  if v_uid is null then raise exception 'ไม่มีสมาชิก role user ให้ทดสอบ'; end if;
  update public.profiles
     set status = 'active', trust_level = 'new', first_name = 'ทดสอบ', last_name = 'ระบบ'
   where id = v_uid;
  -- กันออเดอร์ค้างจ่ายจริงของสมาชิกคนนี้ทำให้ติด TOO_MANY_PENDING_ORDERS
  update public.app_settings set value = '1000'::jsonb where key = 'max_pending_orders_per_user';

  select pv.id, pv.product_id into v_var, v_prod
  from public.product_variants pv
  join public.products p on p.id = pv.product_id
  where p.status = 'active' and p.price_normal is not null and coalesce(p.size_system, '') <> 'shoes'
    and (select count(*) from public.product_items pi where pi.variant_id = pv.id and pi.condition_status = 'available') >= 2
  limit 1;
  if v_var is null then raise exception 'ไม่มีไซส์ที่มีชุดจริงพร้อมเช่า 2 ตัวขึ้นไปให้ทดสอบ'; end if;

  -- ทุกตัวยังไม่คืนทุน + มีมัดจำสมาชิกใหม่ = มัดจำปกติ + 500
  update public.products set cost_price = 100000000, deposit_new_member = null where id = v_prod;
  select public.unit_deposit(pi.id) into v_normal
  from public.product_items pi where pi.variant_id = v_var and pi.condition_status = 'available' limit 1;
  update public.products set deposit_new_member = v_normal + 500 where id = v_prod;

  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
  v_date := pg_temp.t49_date(v_var);
  if v_date is null then raise exception 'หาวันว่างของไซส์ทดสอบไม่เจอใน 100 วัน'; end if;

  -- ตัวแรก / ตัวถัดไปตามลำดับเดิม (regular)
  select f.item_id into v_first from public.member_unit_options(v_var,
    daterange(v_date, v_date + 1 + public.setting_int('buffer_days_after'), '[]'), null, false) f order by f.rank limit 1;
  select f.item_id into v_second from public.member_unit_options(v_var,
    daterange(v_date, v_date + 1 + public.setting_int('buffer_days_after'), '[]'), null, false) f order by f.rank offset 1 limit 1;

  -- ---------- 1) new + ชุดยังไม่คืนทุน → มัดจำสมาชิกใหม่ ----------
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)));
  if not (v_r ->> 'ok')::boolean then raise exception 'กรณี 1: จองไม่ได้ (%)', v_r ->> 'error'; end if;
  if (v_r #>> '{lines,0,deposit}')::numeric <> v_normal + 500 or v_r #>> '{lines,0,kind}' <> 'new_member' then
    raise exception 'กรณี 1: ต้องได้มัดจำสมาชิกใหม่ % (ได้ %)', v_normal + 500, v_r -> 'lines';
  end if;

  -- quote_lines ต้องตรงกับการจองจริง
  v_q := public.quote_lines(jsonb_build_array(pg_temp.t49_line(v_var, v_date)), 'pickup');
  if (v_q #>> '{0,deposit}')::numeric <> v_normal + 500 or v_q #>> '{0,deposit_kind}' <> 'new_member'
     or (v_q #>> '{0,recovered}')::boolean then
    raise exception 'กรณี 1q: quote_lines ไม่ตรงกับการจอง (%)', v_q -> 0;
  end if;

  -- ก่อนเลือกวัน: ไม่มีตัวที่คืนทุนเลย → มัดจำสมาชิกใหม่
  if (select min_deposit from public.variant_price_ranges(array[v_var])) <> v_normal + 500 then
    raise exception 'กรณี 1r: มัดจำก่อนเลือกวันของลูกค้า new ต้องเป็นมัดจำสมาชิกใหม่';
  end if;
  -- ป้ายชุดใหม่
  if not exists (select 1 from public.new_costume_ids(array[v_prod]) x where x = v_prod) then
    raise exception 'กรณี 1b: แบบที่ไม่มีตัวคืนทุนเลยต้องได้ป้ายชุดใหม่';
  end if;

  -- ---------- 2) watchlist ถือเป็น new ----------
  update public.profiles set trust_level = 'watchlist' where id = v_uid;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)));
  if v_r #>> '{lines,0,kind}' is distinct from 'new_member' then raise exception 'กรณี 2: watchlist ต้องใช้มัดจำสมาชิกใหม่ (%)', v_r; end if;

  -- ---------- 3) regular → มัดจำปกติ ----------
  update public.profiles set trust_level = 'regular' where id = v_uid;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)));
  if (v_r #>> '{lines,0,deposit}')::numeric <> v_normal or v_r #>> '{lines,0,kind}' <> 'normal' then
    raise exception 'กรณี 3: regular ต้องได้มัดจำปกติ % (ได้ %)', v_normal, v_r;
  end if;
  if (select min_deposit from public.variant_price_ranges(array[v_var])) <> v_normal then
    raise exception 'กรณี 3r: มัดจำก่อนเลือกวันของ regular ต้องเป็นมัดจำปกติ';
  end if;
  update public.profiles set trust_level = 'new' where id = v_uid;

  -- ---------- 4) new แต่ไม่ได้กรอกมัดจำสมาชิกใหม่ → มัดจำปกติ ----------
  update public.products set deposit_new_member = null where id = v_prod;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)));
  if (v_r #>> '{lines,0,deposit}')::numeric <> v_normal or v_r #>> '{lines,0,kind}' <> 'normal' then
    raise exception 'กรณี 4: ไม่ได้กรอกมัดจำสมาชิกใหม่ต้องใช้มัดจำปกติ (%)', v_r;
  end if;
  update public.products set deposit_new_member = v_normal + 500 where id = v_prod;

  -- ---------- 5) new + ชุดคืนทุนแล้ว → มัดจำปกติ · ไม่มีป้ายชุดใหม่ ----------
  update public.products set cost_price = 0 where id = v_prod;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)));
  if (v_r #>> '{lines,0,deposit}')::numeric <> v_normal or v_r #>> '{lines,0,kind}' <> 'normal' then
    raise exception 'กรณี 5: ชุดคืนทุนแล้วต้องใช้มัดจำปกติ (%)', v_r;
  end if;
  if exists (select 1 from public.new_costume_ids(array[v_prod])) then
    raise exception 'กรณี 5b: แบบที่คืนทุนแล้วต้องไม่มีป้ายชุดใหม่';
  end if;
  update public.products set cost_price = 100000000 where id = v_prod;

  -- ---------- 6) new ได้ตัวที่คืนทุนแล้วก่อน · regular ได้ตามลำดับเดิม ----------
  -- ทำให้ "ตัวถัดไป" คืนทุนแล้ว ด้วยออเดอร์ completed ในอดีตที่ค่าเช่าสูงกว่าต้นทุน
  insert into public.orders (order_number, user_id, status, delivery_method, ship_name, ship_phone, has_rental,
                             rental_total, deposit_total, laundry_total, shipping_fee, grand_total)
  values ('T49-PAST', v_uid, 'completed', 'pickup', 'test', '0000000000', true, 0, 0, 0, 0, 0)
  returning id into v_order;
  insert into public.order_items (order_id, variant_id, product_item_id, start_date, end_date, blocked_during,
                                  rental_price, deposit_amount, laundry_fee, rental_days, base_rental_price,
                                  extra_day_rate, extra_days_fee)
  values (v_order, v_var, v_second, date '2020-01-01', date '2020-01-02', daterange('2020-01-01', '2020-01-03', '[]'),
          200000000, 0, 0, 1, 200000000, 0, 0);
  if not public.unit_recovered(v_second) or public.unit_recovered(v_first) then
    raise exception 'กรณี 6: เตรียมข้อมูลไม่ได้ (ตัวถัดไปต้องคืนทุน ตัวแรกต้องยังไม่คืนทุน)';
  end if;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)));
  if (v_r #>> '{lines,0,item}')::uuid is distinct from v_second or v_r #>> '{lines,0,kind}' <> 'normal' then
    raise exception 'กรณี 6a: ลูกค้า new ต้องได้ตัวที่คืนทุนแล้วก่อน (%)', v_r;
  end if;
  update public.profiles set trust_level = 'regular' where id = v_uid;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)));
  if (v_r #>> '{lines,0,item}')::uuid is distinct from v_first then
    raise exception 'กรณี 6b: ลูกค้า regular ต้องได้ตามลำดับเดิม (%)', v_r;
  end if;
  update public.profiles set trust_level = 'new' where id = v_uid;
  -- มีตัวคืนทุนแล้ว 1 ตัว → มัดจำก่อนเลือกวันของ new = มัดจำปกติ · ไม่มีป้ายชุดใหม่
  if (select min_deposit from public.variant_price_ranges(array[v_var])) <> v_normal then
    raise exception 'กรณี 6c: ไซส์ที่มีตัวคืนทุนแล้วต้องแสดงมัดจำปกติก่อนเลือกวัน';
  end if;
  if exists (select 1 from public.new_costume_ids(array[v_prod])) then
    raise exception 'กรณี 6d: แบบที่มีตัวคืนทุนแล้วต้องไม่มีป้ายชุดใหม่';
  end if;
  delete from public.order_items where order_id = v_order;
  delete from public.orders where id = v_order;

  -- ---------- 7) เพดานชุดต่อออเดอร์ของลูกค้า new ----------
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date), pg_temp.t49_line(v_var, v_date),
                                           pg_temp.t49_line(v_var, v_date)));
  if coalesce(v_r ->> 'error', '') not like '%NEW_MEMBER_SET_LIMIT%' then
    raise exception 'กรณี 7a: new จอง 3 ชุดต้องได้ NEW_MEMBER_SET_LIMIT (%)', v_r;
  end if;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date), pg_temp.t49_line(v_var, v_date)));
  if coalesce(v_r ->> 'error', '') like '%NEW_MEMBER_SET_LIMIT%' then
    raise exception 'กรณี 7b: new จอง 2 ชุดต้องไม่ติดเพดาน';
  end if;
  update public.profiles set trust_level = 'regular' where id = v_uid;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date), pg_temp.t49_line(v_var, v_date),
                                           pg_temp.t49_line(v_var, v_date)));
  if coalesce(v_r ->> 'error', '') like '%NEW_MEMBER_SET_LIMIT%' then
    raise exception 'กรณี 7c: regular ต้องไม่มีเพดานชุดต่อออเดอร์';
  end if;
  update public.profiles set trust_level = 'new' where id = v_uid;

  -- ---------- 8) แยกชิ้น: ส่วนต่างมัดจำตามสัดส่วน (ข้ามถ้าไม่มีชุดที่เปิดเช่าแยกชิ้น) ----------
  select inc.id, pv.id, pv.product_id into v_inc, v_pvar, v_pprod
  from public.product_inclusions inc
  join public.product_variants pv on pv.product_id = inc.product_id
  join public.products p on p.id = pv.product_id
  where inc.rental_price is not null and inc.shoe_product_id is null and p.status = 'active'
    and p.price_normal is not null
    and exists (select 1 from public.product_items pi where pi.variant_id = pv.id and pi.condition_status = 'available')
  limit 1;
  if v_inc is null then
    raise notice 'กรณี 8 ข้าม: ไม่มีชุดที่เปิดเช่าแยกชิ้น';
  else
    update public.products set cost_price = 100000000 where id = v_pprod;
    v_pdate := pg_temp.t49_date(v_pvar, 'pickup', jsonb_build_array(v_inc));
    if v_pdate is null then
      raise notice 'กรณี 8 ข้าม: หาวันว่างของชิ้นไม่เจอ';
    else
      select f.price, f.deposit into v_price, v_normal
      from public.member_unit_options(v_pvar, daterange(v_pdate, v_pdate + 1 + public.setting_int('buffer_days_after'), '[]'),
                                      array[v_inc::text], true) f order by f.rank limit 1;
      update public.products set deposit_new_member = v_normal + 400 where id = v_pprod;
      v_prent := public.pieces_rent(v_pprod, v_price, array[v_inc::text]);
      v_expect := greatest(public.pieces_deposit(v_normal, v_prent)
                           + case when v_price > 0 then ceil(400 * least(v_prent / v_price, 1)) else 0 end, 0);
      v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_pvar, v_pdate, jsonb_build_array(v_inc))));
      if not (v_r ->> 'ok')::boolean then raise exception 'กรณี 8: จองแยกชิ้นไม่ได้ (%)', v_r ->> 'error'; end if;
      if (v_r #>> '{lines,0,deposit}')::numeric <> v_expect or v_r #>> '{lines,0,kind}' <> 'new_member' then
        raise exception 'กรณี 8a: มัดจำแยกชิ้นต้องเป็น % (ได้ %)', v_expect, v_r -> 'lines';
      end if;
      -- regular ได้มัดจำแยกชิ้นเดิม
      update public.profiles set trust_level = 'regular' where id = v_uid;
      v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_pvar, v_pdate, jsonb_build_array(v_inc))));
      if (v_r #>> '{lines,0,deposit}')::numeric <> public.pieces_deposit(v_normal, v_prent) then
        raise exception 'กรณี 8b: regular แยกชิ้นต้องได้มัดจำแยกชิ้นเดิม (%)', v_r -> 'lines';
      end if;
      update public.profiles set trust_level = 'new' where id = v_uid;
      -- ชิ้นแยกไม่นับเพดาน: 2 ชุด + 1 ชิ้นแยก
      v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date), pg_temp.t49_line(v_var, v_date),
                                               pg_temp.t49_line(v_pvar, v_pdate, jsonb_build_array(v_inc))));
      if coalesce(v_r ->> 'error', '') like '%NEW_MEMBER_SET_LIMIT%' then
        raise exception 'กรณี 8c: ชิ้นแยกต้องไม่นับเพดานชุด';
      end if;
    end if;
  end if;

  -- ---------- 9) กรณีเดิม ----------
  -- 9a ชื่อไม่ครบ
  update public.profiles set last_name = null where id = v_uid;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)));
  if coalesce(v_r ->> 'error', '') not like '%NAME_REQUIRED%' then raise exception 'กรณี 9a: ต้องได้ NAME_REQUIRED (%)', v_r; end if;
  update public.profiles set last_name = 'ระบบ' where id = v_uid;

  -- 9b ระงับ / 9c แบล็กลิสต์
  update public.profiles set status = 'suspended' where id = v_uid;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)));
  if coalesce(v_r ->> 'error', '') not like '%ACCOUNT_NOT_ALLOWED%' then raise exception 'กรณี 9b: บัญชีระงับต้องจองไม่ได้ (%)', v_r; end if;
  update public.profiles set status = 'active', trust_level = 'blacklisted' where id = v_uid;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)));
  if coalesce(v_r ->> 'error', '') not like '%ACCOUNT_NOT_ALLOWED%' then raise exception 'กรณี 9c: แบล็กลิสต์ต้องจองไม่ได้ (%)', v_r; end if;
  update public.profiles set trust_level = 'new' where id = v_uid;

  -- 9d รายการว่าง · 9e จำนวนวันผิด · 9f วันกระชั้น · 9g วิธีรับผิด · 9h ส่งแต่ไม่มีที่อยู่
  v_r := pg_temp.t49_try('[]'::jsonb);
  if coalesce(v_r ->> 'error', '') not like '%INVALID_ITEMS%' then raise exception 'กรณี 9d: (%)', v_r; end if;
  v_r := pg_temp.t49_try(jsonb_build_array(jsonb_build_object('variant_id', v_var, 'start_date', v_date, 'rental_days', 0)));
  if coalesce(v_r ->> 'error', '') not like '%INVALID_RENTAL_DAYS%' then raise exception 'กรณี 9e: (%)', v_r; end if;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, (now() at time zone 'Asia/Bangkok')::date)));
  if coalesce(v_r ->> 'error', '') not like '%START_DATE_TOO_SOON%' then raise exception 'กรณี 9f: (%)', v_r; end if;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)), 'fly');
  if coalesce(v_r ->> 'error', '') not like '%INVALID_DELIVERY_METHOD%' then raise exception 'กรณี 9g: (%)', v_r; end if;
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)), 'ship', null, false);
  if coalesce(v_r ->> 'error', '') not like '%INVALID_ADDRESS%' then raise exception 'กรณี 9h: (%)', v_r; end if;

  -- 9i จัดส่ง: ใช้ขนส่งตัวแรกที่เปิดอยู่ (ไม่ใช่ไรเดอร์) ที่อยู่กรุงเทพฯ
  select k into v_fee_key
  from jsonb_object_keys((select s.value from public.app_settings s where s.key = 'ship_carrier_fees')) k
  where k <> 'rider' limit 1;
  v_sdate := pg_temp.t49_date(v_var, 'ship');
  if v_sdate is null then
    raise notice 'กรณี 9i ข้าม: หาวันว่างแบบจัดส่งไม่เจอ';
  else
    v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_sdate)), 'ship', v_fee_key);
    if not (v_r ->> 'ok')::boolean then raise exception 'กรณี 9i: จองแบบจัดส่งไม่ได้ (%)', v_r ->> 'error'; end if;
  end if;

  -- 9j ไม่ได้ล็อกอิน
  perform set_config('request.jwt.claims', '', true);
  v_r := pg_temp.t49_try(jsonb_build_array(pg_temp.t49_line(v_var, v_date)));
  if coalesce(v_r ->> 'error', '') not like '%NOT_AUTHENTICATED%' then raise exception 'กรณี 9j: (%)', v_r; end if;
  -- ไม่ล็อกอินดูราคา = new
  if (select min_deposit from public.variant_price_ranges(array[v_var])) <> (select deposit_new_member from public.products where id = v_prod) then
    raise exception 'กรณี 9k: คนที่ไม่ล็อกอินต้องเห็นมัดจำแบบลูกค้า new';
  end if;

  raise notice 'STEP 49: ผ่านทุกกรณี';
end $$;

rollback;
