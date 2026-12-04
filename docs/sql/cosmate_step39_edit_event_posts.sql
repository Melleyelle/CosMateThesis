-- =====================================================================
-- CosMate Step 39: แก้ไขข้อความโพสต์/ข้อความตอบกลับของตัวเองในหน้าอีเวนต์
-- ---------------------------------------------------------------------
--   · แก้ได้เฉพาะข้อความของตัวเอง (รูปแก้ไม่ได้ ลบโพสต์แล้วโพสต์ใหม่แทน) · กติกาความยาวเดียวกับตอนโพสต์
--   · เก็บเวลาที่แก้ล่าสุดใน edited_at → หน้าเว็บแสดง "แก้ไขแล้ว" ให้คนอื่นรู้ว่าข้อความเปลี่ยน
--   · โพสต์/ข้อความที่ร้านซ่อนแล้วแก้ไม่ได้ (กันแก้แล้วขอให้ร้านแสดงใหม่)
--   · ยังห้ามลูกค้า update ตารางตรง ๆ (Step 35) — แก้ผ่านฟังก์ชันด้านล่างเท่านั้น
--
-- รันหลัง Step 38 · รันซ้ำได้
-- =====================================================================

alter table public.event_posts add column if not exists edited_at timestamptz;
alter table public.event_post_replies add column if not exists edited_at timestamptz;


create or replace function public.edit_event_post(p_post_id uuid, p_body text)
returns timestamptz
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_post record;
  v_at   timestamptz := now();
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;

  select id, user_id, is_hidden, image_paths into v_post from public.event_posts where id = p_post_id for update;
  if v_post.id is null or v_post.user_id <> v_uid then raise exception 'POST_NOT_FOUND'; end if;
  if v_post.is_hidden then raise exception 'POST_HIDDEN'; end if;
  -- โพสต์ที่ไม่มีรูปต้องเหลือข้อความ (กติกาเดียวกับ event_posts_not_empty)
  if char_length(v_body) > 280 or (v_body = '' and cardinality(v_post.image_paths) = 0) then
    raise exception 'INVALID_POST';
  end if;

  update public.event_posts set body = v_body, edited_at = v_at where id = p_post_id;
  return v_at;
end $$;

revoke all on function public.edit_event_post(uuid, text) from public, anon;
grant execute on function public.edit_event_post(uuid, text) to authenticated;


create or replace function public.edit_event_reply(p_reply_id uuid, p_body text)
returns timestamptz
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_body  text := btrim(coalesce(p_body, ''));
  v_reply record;
  v_at    timestamptz := now();
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if char_length(v_body) not between 1 and 280 then raise exception 'INVALID_REPLY'; end if;

  select id, user_id, is_hidden into v_reply from public.event_post_replies where id = p_reply_id for update;
  if v_reply.id is null or v_reply.user_id <> v_uid then raise exception 'REPLY_NOT_FOUND'; end if;
  if v_reply.is_hidden then raise exception 'POST_HIDDEN'; end if;

  update public.event_post_replies set body = v_body, edited_at = v_at where id = p_reply_id;
  return v_at;
end $$;

revoke all on function public.edit_event_reply(uuid, text) from public, anon;
grant execute on function public.edit_event_reply(uuid, text) to authenticated;
