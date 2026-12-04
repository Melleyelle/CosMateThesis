-- =====================================================================
-- CosMate Step 40: แก้ไขโพสต์ในหน้าอีเวนต์ให้ลบ/เพิ่มรูปได้ด้วย (ต่อจาก Step 39 ที่แก้ได้แค่ข้อความ)
-- ---------------------------------------------------------------------
--   · edit_event_post รับรายการรูปทั้งหมดหลังแก้ (p_image_paths) แทนการแก้แค่ข้อความ
--       - รูปเดิมที่ยังอยู่ในรายการ = เก็บไว้ · ไม่อยู่ = เอาออก (หน้าเว็บลบไฟล์ใน bucket ให้หลังบันทึกสำเร็จ)
--       - รูปใหม่ต้องเป็นไฟล์ที่ผู้โพสต์อัปโหลดเองที่ photos/<user id>/ (กติกาเดียวกับตอนโพสต์)
--       - ไม่เกิน 4 รูป และต้องเหลือข้อความหรือรูปอย่างน้อยหนึ่งอย่าง
--   · p_image_paths = null → คงรูปเดิม (แก้แค่ข้อความ)
--   · ลบฟังก์ชันแบบ 2 พารามิเตอร์ของ Step 39 ทิ้ง กัน PostgREST เลือกผิดตัว
--
-- รันหลัง Step 39 · รันซ้ำได้
-- =====================================================================

drop function if exists public.edit_event_post(uuid, text);

create or replace function public.edit_event_post(p_post_id uuid, p_body text, p_image_paths text[] default null)
returns timestamptz
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_body  text := btrim(coalesce(p_body, ''));
  v_post  record;
  v_paths text[];
  v_at    timestamptz := now();
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;

  select id, user_id, is_hidden, image_paths into v_post from public.event_posts where id = p_post_id for update;
  if v_post.id is null or v_post.user_id <> v_uid then raise exception 'POST_NOT_FOUND'; end if;
  if v_post.is_hidden then raise exception 'POST_HIDDEN'; end if;

  v_paths := coalesce(p_image_paths, v_post.image_paths);

  if char_length(v_body) > 280 or cardinality(v_paths) > 4 or (v_body = '' and cardinality(v_paths) = 0) then
    raise exception 'INVALID_POST';
  end if;
  -- รูปที่ไม่ใช่ของเดิมในโพสต์นี้ ต้องอยู่ในโฟลเดอร์ของผู้โพสต์เอง · ห้ามรูปซ้ำ
  if exists (
    select 1 from unnest(v_paths) p
     where not (p = any (v_post.image_paths)) and p not like 'photos/' || v_uid::text || '/%'
  ) or (select count(distinct p) from unnest(v_paths) p) <> cardinality(v_paths) then
    raise exception 'INVALID_POST';
  end if;

  update public.event_posts set body = v_body, image_paths = v_paths, edited_at = v_at where id = p_post_id;
  return v_at;
end $$;

revoke all on function public.edit_event_post(uuid, text, text[]) from public, anon;
grant execute on function public.edit_event_post(uuid, text, text[]) to authenticated;
