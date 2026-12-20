-- =====================================================================
-- CosMate Step 54: โพสต์ความประทับใจในอีเวนต์ได้ตั้งแต่วันเริ่มงาน
-- ---------------------------------------------------------------------
--   · เดิม (Step 35) create_event_post โพสต์ได้หลังวันจบงานเท่านั้น (EVENT_NOT_ENDED)
--   · ใหม่: โพสต์ได้เมื่อ start_date <= วันนี้ (เวลาไทย) · ก่อนวันเริ่มงาน → EVENT_NOT_STARTED
--   · ตอบกลับ / ไลก์ ไม่ได้เช็กวันอยู่แล้ว (ต้องมีโพสต์ก่อน) จึงไม่ต้องแก้
--
-- คัดลอก create_event_post จาก Step 35 · ส่วนที่เปลี่ยนมีป้าย "Step 54"
-- รันหลัง Step 35 · รันซ้ำได้
-- =====================================================================

create or replace function public.create_event_post(
  p_event_id uuid,
  p_body text,
  p_image_paths text[],
  p_anonymous boolean default false
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_body  text := btrim(coalesce(p_body, ''));
  v_paths text[] := coalesce(p_image_paths, '{}');
  v_id    uuid;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;

  if not exists (select 1 from public.events e where e.id = p_event_id and e.is_published) then
    raise exception 'EVENT_NOT_FOUND';
  end if;
  -- Step 54: โพสต์ได้ตั้งแต่วันเริ่มงาน (เดิมต้องรอหลังวันจบงาน)
  if exists (
    select 1 from public.events e
     where e.id = p_event_id and e.start_date > (now() at time zone 'Asia/Bangkok')::date
  ) then
    raise exception 'EVENT_NOT_STARTED';
  end if;

  if char_length(v_body) > 280 or cardinality(v_paths) > 4 or (v_body = '' and cardinality(v_paths) = 0) then
    raise exception 'INVALID_POST';
  end if;
  -- รูปต้องเป็นไฟล์ที่ผู้โพสต์อัปโหลดเองในโฟลเดอร์ของตัวเอง
  if exists (select 1 from unnest(v_paths) p where p not like 'photos/' || v_uid::text || '/%') then
    raise exception 'INVALID_POST';
  end if;

  -- กันสแปม: ไม่เกิน 10 โพสต์ต่อคนต่องาน
  if (select count(*) from public.event_posts where event_id = p_event_id and user_id = v_uid) >= 10 then
    raise exception 'POST_LIMIT';
  end if;

  insert into public.event_posts (event_id, user_id, body, image_paths, author_name)
  values (p_event_id, v_uid, v_body, v_paths, public.event_author_name(v_uid, coalesce(p_anonymous, false)))
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.create_event_post(uuid, text, text[], boolean) from public, anon;
grant execute on function public.create_event_post(uuid, text, text[], boolean) to authenticated;
