-- =====================================================================
-- ทดสอบ Step 55: ระบบออกรหัสอ้างอิงชุด (หมวด-เลขรัน-สี)
-- รันทั้งไฟล์ใน SQL Editor หลังรัน Step 55
-- ทุกอย่างอยู่ใน transaction แล้ว rollback (เลขรันที่ขอไประหว่างทดสอบจะข้ามไป ซึ่งไม่เป็นไร)
-- ผ่าน = เห็น NOTICE "STEP 55: ผ่านทุกกรณี" · ไม่ผ่าน = error บอกกรณีที่พัง
-- =====================================================================

begin;

do $$
declare
  v_uid  uuid;
  v_err  text;
  v_a    int;
  v_b    int;
  v_ok   boolean;
begin
  -- 1) รูปแบบรหัส: ใหม่ผ่าน · เดิมยังผ่าน · ผิดรูปแบบไม่ผ่าน
  v_ok := 'CP-0042-BLACK' ~ '^(CP|FC|PS)-[0-9]{4,}-(BLACK|WHITE|GRAY|RED|PINK|ORANGE|YELLOW|GREEN|BLUE|PURPLE|BROWN|MULTICOLOR)$';
  if not v_ok then raise exception 'กรณี 1a: CP-0042-BLACK ต้องผ่าน'; end if;

  begin
    update public.products set sku_prefix = 'XX-0001-BLACK' where id = (select id from public.products limit 1);
    raise exception 'กรณี 1b: หมวด XX ต้องไม่ผ่าน';
  exception when check_violation then null;
  end;

  begin
    update public.products set sku_prefix = 'CP-12-BLACK' where id = (select id from public.products limit 1);
    raise exception 'กรณี 1c: เลขรันน้อยกว่า 4 หลักต้องไม่ผ่าน';
  exception when check_violation then null;
  end;

  begin
    update public.products set sku_prefix = 'CP-0001-SILVER' where id = (select id from public.products limit 1);
    raise exception 'กรณี 1d: สีที่ไม่อยู่ในรายการต้องไม่ผ่าน';
  exception when check_violation then null;
  end;

  -- ชุดเดิมทุกชุดยังผ่านข้อบังคับใหม่ (constraint ถูกสร้างได้ = ผ่านแล้ว แต่เช็กซ้ำให้ชัด)
  if exists (
    select 1 from public.products
    where not (sku_prefix ~ '^[A-Z0-9]{2,12}$'
      or sku_prefix ~ '^[A-Z0-9]{2,6}-(BLACK|WHITE|GRAY|RED|PINK|ORANGE|YELLOW|GREEN|BLUE|PURPLE|BROWN|MULTICOLOR)$'
      or sku_prefix ~ '^(CP|FC|PS)-[0-9]{4,}-(BLACK|WHITE|GRAY|RED|PINK|ORANGE|YELLOW|GREEN|BLUE|PURPLE|BROWN|MULTICOLOR)$')
  ) then
    raise exception 'กรณี 1e: มีชุดเดิมที่รหัสไม่ผ่านรูปแบบ';
  end if;

  -- 2) ลูกค้าขอเลขรันไม่ได้
  select p.id into v_uid from public.profiles p where p.role = 'user' order by p.created_at limit 1;
  if v_uid is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
    begin
      perform public.reserve_sku_number();
      v_err := null;
    exception when others then v_err := sqlerrm;
    end;
    if coalesce(v_err, '') not like '%NOT_ADMIN%' then
      raise exception 'กรณี 2: ลูกค้าเรียก reserve_sku_number ต้องได้ NOT_ADMIN (ได้ %)', v_err;
    end if;
  else
    raise notice 'ข้ามกรณี 2: ไม่มีสมาชิก role user';
  end if;

  -- 3) แอดมินขอเลขได้ และเลขไม่ซ้ำกัน (เพิ่มขึ้นเรื่อย ๆ)
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.profiles where role = 'admin' order by created_at limit 1),
                      'role', 'authenticated')::text, true);
  if public.is_admin() then
    v_a := public.reserve_sku_number();
    v_b := public.reserve_sku_number();
    if v_a is null or v_b <= v_a then
      raise exception 'กรณี 3: เลขรันต้องเพิ่มขึ้นและไม่ซ้ำ (ได้ % แล้ว %)', v_a, v_b;
    end if;
  else
    raise notice 'ข้ามกรณี 3: ไม่มีบัญชี role admin ในฐานข้อมูล';
  end if;

  -- 4) รหัสซ้ำบันทึกไม่ได้
  if (select count(*) from public.products) >= 2 then
    begin
      update public.products set sku_prefix = 'CP-9999-BLACK'
      where id in (select id from public.products order by created_at limit 2);
      raise exception 'กรณี 4: รหัสซ้ำสองชุดต้องไม่ผ่าน';
    exception when unique_violation then null;
    end;
  else
    raise notice 'ข้ามกรณี 4: มีชุดน้อยกว่า 2 ชุด';
  end if;

  perform set_config('request.jwt.claims', '', true);
  raise notice 'STEP 55: ผ่านทุกกรณี';
end $$;

rollback;
