-- =====================================================================
-- CosMate Step 35: โพสต์ความประทับใจในงานที่จบแล้ว (แทนแกลเลอรีรูป event_photos)
-- ---------------------------------------------------------------------
--   · event_posts         โพสต์ = ข้อความไม่เกิน 280 ตัวอักษร + รูป 0–4 รูป (ต้องมีอย่างใดอย่างหนึ่ง)
--   · event_post_replies  ตอบกลับชั้นเดียวใต้โพสต์ · ตอบคำตอบของคนอื่นเก็บชื่อไว้ใน reply_to_name (@ชื่อ)
--   · event_post_likes / event_reply_likes  ไลก์ได้ทั้งโพสต์และคำตอบ · ตัวนับเก็บไว้ที่แถวโพสต์/คำตอบ
--   · เขียนผ่านฟังก์ชันด้านล่างเท่านั้น (เช็กงานจบแล้ว · ขอบเขตรูป · ชื่อผู้โพสต์จาก profiles)
--     ลบของตัวเองได้ตรง ๆ · แอดมินซ่อน/แสดงได้ (ไม่ลบ ย้อนกลับได้)
--   · รูปอัปโหลดไป bucket event-images ที่ photos/<user id>/... ตามเดิม (ใช้ storage policy เดิมของ event_photos)
--   · ย้ายรูปเดิมใน event_photos มาเป็นโพสต์ละ 1 รูป (คำบรรยาย → ข้อความ) · ไม่ลบตาราง event_photos
--     ถ้าตรวจแล้วข้อมูลครบ ลบเองได้ภายหลัง: drop table public.event_photos;
--
-- รันหลัง Step 34 · รันซ้ำได้
-- =====================================================================


-- 1) ตาราง ----------------------------------------------------------------

create table if not exists public.event_posts (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  body        text not null default '' check (char_length(body) <= 280),
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 4),
  author_name text not null,
  is_hidden   boolean not null default false,
  like_count  integer not null default 0,
  reply_count integer not null default 0,
  created_at  timestamptz not null default now(),
  constraint event_posts_not_empty check (char_length(btrim(body)) > 0 or cardinality(image_paths) > 0)
);
create index if not exists event_posts_event_idx on public.event_posts (event_id, created_at desc);
create index if not exists event_posts_user_idx on public.event_posts (user_id);

create table if not exists public.event_post_replies (
  id            uuid primary key default gen_random_uuid(),
  post_id       uuid not null references public.event_posts (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  body          text not null check (char_length(btrim(body)) between 1 and 280),
  author_name   text not null,
  reply_to_name text,
  is_hidden     boolean not null default false,
  like_count    integer not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists event_post_replies_post_idx on public.event_post_replies (post_id, created_at);

create table if not exists public.event_post_likes (
  post_id    uuid not null references public.event_posts (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists event_post_likes_user_idx on public.event_post_likes (user_id);

create table if not exists public.event_reply_likes (
  reply_id   uuid not null references public.event_post_replies (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reply_id, user_id)
);
create index if not exists event_reply_likes_user_idx on public.event_reply_likes (user_id);


-- 2) RLS ------------------------------------------------------------------
-- อ่าน: ทุกคนเห็นของที่ไม่ถูกซ่อนในงานที่เผยแพร่ · เจ้าของเห็นของตัวเองเสมอ · แอดมินเห็นทั้งหมด
-- เขียน: ผ่านฟังก์ชัน security definer เท่านั้น ยกเว้นลบของตัวเอง และแอดมินแก้ is_hidden

alter table public.event_posts enable row level security;
alter table public.event_post_replies enable row level security;
alter table public.event_post_likes enable row level security;
alter table public.event_reply_likes enable row level security;

drop policy if exists event_posts_read on public.event_posts;
create policy event_posts_read on public.event_posts for select using (
  public.is_admin()
  or user_id = auth.uid()
  or (not is_hidden and exists (select 1 from public.events e where e.id = event_id and e.is_published))
);

drop policy if exists event_posts_delete_own on public.event_posts;
create policy event_posts_delete_own on public.event_posts for delete using (user_id = auth.uid() or public.is_admin());

drop policy if exists event_posts_admin_update on public.event_posts;
create policy event_posts_admin_update on public.event_posts for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists event_post_replies_read on public.event_post_replies;
create policy event_post_replies_read on public.event_post_replies for select using (
  public.is_admin()
  or user_id = auth.uid()
  or (not is_hidden and exists (select 1 from public.event_posts p where p.id = post_id))  -- RLS ของโพสต์กรองต่อให้
);

drop policy if exists event_post_replies_delete_own on public.event_post_replies;
create policy event_post_replies_delete_own on public.event_post_replies for delete using (user_id = auth.uid() or public.is_admin());

drop policy if exists event_post_replies_admin_update on public.event_post_replies;
create policy event_post_replies_admin_update on public.event_post_replies for update using (public.is_admin()) with check (public.is_admin());

-- ไลก์: อ่านได้แค่ของตัวเอง (ใช้แสดงสถานะปุ่ม) · ยอดรวมอ่านจาก like_count
drop policy if exists event_post_likes_own on public.event_post_likes;
create policy event_post_likes_own on public.event_post_likes for select using (user_id = auth.uid());

drop policy if exists event_reply_likes_own on public.event_reply_likes;
create policy event_reply_likes_own on public.event_reply_likes for select using (user_id = auth.uid());

-- คอลัมน์ตัวนับห้ามแอดมินแก้ตรง ๆ ผ่าน update policy (แก้ได้แค่ is_hidden)
revoke update on public.event_posts from authenticated;
grant update (is_hidden) on public.event_posts to authenticated;
revoke update on public.event_post_replies from authenticated;
grant update (is_hidden) on public.event_post_replies to authenticated;


-- 3) ตัวนับคำตอบ (ทั้งตอนตอบและตอนลบ) --------------------------------------

create or replace function public.event_reply_count_sync()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.event_posts set reply_count = reply_count + 1 where id = new.post_id;
  else
    update public.event_posts set reply_count = greatest(reply_count - 1, 0) where id = old.post_id;
  end if;
  return null;
end $$;

drop trigger if exists event_reply_count_sync on public.event_post_replies;
create trigger event_reply_count_sync
after insert or delete on public.event_post_replies
for each row execute function public.event_reply_count_sync();


-- 4) ชื่อที่แสดง: ชื่อจริง + อักษรแรกของนามสกุล (เช่น "จิรสุดา ท.") · ไม่แสดงชื่อ = "สมาชิก CosMate"

create or replace function public.event_author_name(p_user_id uuid, p_anonymous boolean)
returns text
language sql
stable
security definer
set search_path to ''
as $$
  select case
    when p_anonymous then 'สมาชิก CosMate'
    else coalesce(
      nullif(btrim(concat_ws(' ', nullif(btrim(p.first_name), ''), nullif(left(btrim(p.last_name), 1) || '.', '.'))), ''),
      'สมาชิก CosMate'
    )
  end
  from (select 1) x
  left join public.profiles p on p.id = p_user_id
$$;
revoke all on function public.event_author_name(uuid, boolean) from public, anon, authenticated;


-- 5) โพสต์ ----------------------------------------------------------------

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
  if exists (
    select 1 from public.events e
     where e.id = p_event_id and e.end_date >= (now() at time zone 'Asia/Bangkok')::date
  ) then
    raise exception 'EVENT_NOT_ENDED';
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


-- 6) ตอบกลับ (ชั้นเดียว) -----------------------------------------------------
-- p_reply_to = id ของคำตอบที่กดตอบ (ไม่บังคับ) → เก็บชื่อคนนั้นไว้แสดงเป็น @ชื่อ

create or replace function public.create_event_reply(p_post_id uuid, p_body text, p_reply_to uuid default null)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_body    text := btrim(coalesce(p_body, ''));
  v_to_name text;
  v_id      uuid;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if char_length(v_body) not between 1 and 280 then raise exception 'INVALID_REPLY'; end if;

  if not exists (
    select 1 from public.event_posts p join public.events e on e.id = p.event_id
     where p.id = p_post_id and not p.is_hidden and e.is_published
  ) then
    raise exception 'POST_NOT_FOUND';
  end if;

  if p_reply_to is not null then
    select r.author_name into v_to_name
      from public.event_post_replies r
     where r.id = p_reply_to and r.post_id = p_post_id and not r.is_hidden;
  end if;

  insert into public.event_post_replies (post_id, user_id, body, author_name, reply_to_name)
  values (p_post_id, v_uid, v_body, public.event_author_name(v_uid, false), v_to_name)
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.create_event_reply(uuid, text, uuid) from public, anon;
grant execute on function public.create_event_reply(uuid, text, uuid) to authenticated;


-- 7) ไลก์ (กดซ้ำ = เลิกไลก์) ---------------------------------------------------

create or replace function public.toggle_event_post_like(p_post_id uuid)
returns table (liked boolean, like_count integer)
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (select 1 from public.event_posts p where p.id = p_post_id and not p.is_hidden) then
    raise exception 'POST_NOT_FOUND';
  end if;

  delete from public.event_post_likes l where l.post_id = p_post_id and l.user_id = v_uid;
  if found then
    update public.event_posts p set like_count = greatest(p.like_count - 1, 0) where p.id = p_post_id;
    liked := false;
  else
    insert into public.event_post_likes (post_id, user_id) values (p_post_id, v_uid);
    update public.event_posts p set like_count = p.like_count + 1 where p.id = p_post_id;
    liked := true;
  end if;
  select p.like_count into like_count from public.event_posts p where p.id = p_post_id;
  return next;
end $$;

revoke all on function public.toggle_event_post_like(uuid) from public, anon;
grant execute on function public.toggle_event_post_like(uuid) to authenticated;

create or replace function public.toggle_event_reply_like(p_reply_id uuid)
returns table (liked boolean, like_count integer)
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (select 1 from public.event_post_replies r where r.id = p_reply_id and not r.is_hidden) then
    raise exception 'REPLY_NOT_FOUND';
  end if;

  delete from public.event_reply_likes l where l.reply_id = p_reply_id and l.user_id = v_uid;
  if found then
    update public.event_post_replies r set like_count = greatest(r.like_count - 1, 0) where r.id = p_reply_id;
    liked := false;
  else
    insert into public.event_reply_likes (reply_id, user_id) values (p_reply_id, v_uid);
    update public.event_post_replies r set like_count = r.like_count + 1 where r.id = p_reply_id;
    liked := true;
  end if;
  select r.like_count into like_count from public.event_post_replies r where r.id = p_reply_id;
  return next;
end $$;

revoke all on function public.toggle_event_reply_like(uuid) from public, anon;
grant execute on function public.toggle_event_reply_like(uuid) to authenticated;


-- 8) ย้ายรูปเดิม (event_photos → โพสต์ละ 1 รูป) · ข้ามรูปที่ย้ายแล้ว รันซ้ำได้ ---------

insert into public.event_posts (event_id, user_id, body, image_paths, author_name, is_hidden, created_at)
select ph.event_id, ph.user_id, left(coalesce(ph.caption, ''), 280), array[ph.image_path], ph.uploader_name, ph.is_hidden, ph.created_at
  from public.event_photos ph
 where not exists (
   select 1 from public.event_posts p where p.event_id = ph.event_id and p.image_paths = array[ph.image_path]
 );
