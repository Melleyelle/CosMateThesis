-- =====================================================================
-- CosMate Step 38: ประเภทงานอีเวนต์ — แอดมินกำหนดเองว่าสีไหนหมายถึงงานแบบไหน
-- ---------------------------------------------------------------------
--   · event_types  ชื่อประเภท (เช่น "งานคอสเพลย์ในห้าง") + คำอธิบาย + สีจากชุดสีอีเวนต์
--     สีอีเวนต์เป็นชุดแยกจากสีของชุด (ไม่มีชมพู ไม่ซ้ำความหมายกับปุ่มหลัก) — ตรงกับ EVENT_COLORS ใน utils/customer/events.ts
--   · events.event_type_id  งานหนึ่งมีประเภทเดียว · ลบประเภท → งานกลายเป็น "ไม่ระบุประเภท" (ไม่ลบงาน)
--   · หน้าเว็บแสดงประเภทเป็นป้ายสี่เหลี่ยมพร้อมชื่อเสมอ (สีของชุดเป็นจุดวงกลมไม่มีข้อความ) จึงไม่สับสนกัน
--   · ย้ายข้อมูลเดิม: สร้างประเภทจากสีเดิมที่มีงานใช้อยู่ (ชมพู→coral ม่วง→lilac เหลือง→amber)
--     ชื่อเป็น "ยังไม่ตั้งชื่อ (สี…เดิม)" ให้แอดมินเปลี่ยนชื่อในหน้า "ประเภทงาน" · คอลัมน์ events.tone เดิมไม่ลบ แต่เลิกใช้
--
-- รันหลัง Step 37 · รันซ้ำได้
-- =====================================================================


-- 1) ตารางประเภทงาน ---------------------------------------------------------

create table if not exists public.event_types (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  description text check (char_length(description) <= 200),
  color       text not null default 'slate'
              check (color in ('sky', 'teal', 'lime', 'amber', 'coral', 'lilac', 'slate')),
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);
create unique index if not exists event_types_name_key on public.event_types (lower(btrim(name)));

alter table public.event_types enable row level security;

-- ทุกคน (รวมคนที่ยังไม่ล็อกอิน) อ่านได้ เพราะใช้แสดงป้ายงานในหน้าลูกค้า · เขียนได้เฉพาะแอดมิน
drop policy if exists event_types_read on public.event_types;
create policy event_types_read on public.event_types for select using (true);

drop policy if exists event_types_admin_write on public.event_types;
create policy event_types_admin_write on public.event_types for all using (public.is_admin()) with check (public.is_admin());

grant select on public.event_types to anon, authenticated;


-- 2) ผูกงานกับประเภท ---------------------------------------------------------

alter table public.events
  add column if not exists event_type_id uuid references public.event_types (id) on delete set null;
create index if not exists events_event_type_idx on public.events (event_type_id);


-- 3) ย้ายสีเดิม (tone) เป็นประเภท · เฉพาะงานที่ยังไม่มีประเภท ------------------------

do $$
declare
  m record;
  v_type uuid;
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'events' and column_name = 'tone'
  ) then
    return;
  end if;

  -- หน้าเว็บเลิกส่ง tone แล้ว → งานใหม่ต้องบันทึกได้แม้คอลัมน์เดิมไม่มีค่า
  execute 'alter table public.events alter column tone drop not null';

  for m in
    select * from (values
      ('pink',   'coral', 'ยังไม่ตั้งชื่อ (สีชมพูเดิม)', 1),
      ('purple', 'lilac', 'ยังไม่ตั้งชื่อ (สีม่วงเดิม)', 2),
      ('yellow', 'amber', 'ยังไม่ตั้งชื่อ (สีเหลืองเดิม)', 3)
    ) as t(tone, color, name, sort_order)
  loop
    if exists (select 1 from public.events e where e.tone::text = m.tone and e.event_type_id is null) then
      select id into v_type from public.event_types where lower(btrim(name)) = lower(m.name);
      if v_type is null then
        insert into public.event_types (name, color, sort_order) values (m.name, m.color, m.sort_order)
        returning id into v_type;
      end if;
      update public.events set event_type_id = v_type where tone::text = m.tone and event_type_id is null;
    end if;
  end loop;
end $$;
