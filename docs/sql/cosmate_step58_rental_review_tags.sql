-- =====================================================================
-- CosMate Step 58: รีวิวชุดเช่าแบบ "ชอบ / ไม่ชอบ แล้วแตะคำ"
-- ---------------------------------------------------------------------
-- 1) product_reviews เพิ่ม liked_tags / disliked_tags (text[] เก็บเป็น key)
--    ข้อความไทยของแต่ละ key อยู่ที่ utils/customer/reviewTags.ts (แก้คำ → แก้ทั้งสองที่)
--    รีวิวเก่าได้ '{}' ทั้งสองฝั่ง จึงผ่าน check และแสดงผลได้ตามเดิม
-- 2) ฟังก์ชันใหม่ submit_rental_review
--    ตรวจคำ → เรียก submit_review เดิม (Step 11 · ไม่แก้) → ใส่คำลงแถวเดียวกัน
--    ทั้งหมดอยู่ใน transaction ของการเรียก rpc ครั้งเดียว ถ้าขั้นไหนพัง รีวิวไม่ถูกบันทึกเลย
--    size_fit คิดจากคำ: tight = small · loose = large · size_accurate = fit
--    เลือกขัดกัน (มากกว่าหนึ่งข้อ) หรือไม่เลือกเลย = null · ส่วนสูงส่ง null เสมอ (เว็บเลิกถามแล้ว)
--
-- ต้องรันก่อน deploy หน้าเว็บ (หน้าเว็บ select คอลัมน์ใหม่ ถ้ายังไม่รัน รีวิวจะโหลดไม่ขึ้น)
-- รันซ้ำได้
-- =====================================================================

-- 1) คอลัมน์ + check ---------------------------------------------------
alter table public.product_reviews
  add column if not exists liked_tags    text[] not null default '{}',
  add column if not exists disliked_tags text[] not null default '{}';

alter table public.product_reviews drop constraint if exists product_reviews_liked_tags_check;
alter table public.product_reviews add constraint product_reviews_liked_tags_check check (
  cardinality(liked_tags) <= 5
  and array_position(liked_tags, null) is null
  and liked_tags <@ array[
    'clean', 'like_new', 'matches_photo', 'like_character', 'photogenic',
    'comfortable', 'size_accurate', 'nice_wig', 'on_time', 'well_packed'
  ]::text[]
);

alter table public.product_reviews drop constraint if exists product_reviews_disliked_tags_check;
alter table public.product_reviews add constraint product_reviews_disliked_tags_check check (
  cardinality(disliked_tags) <= 5
  and array_position(disliked_tags, null) is null
  and disliked_tags <@ array[
    'stain_smell', 'damaged', 'incomplete', 'not_as_photo', 'tight', 'loose',
    'hot', 'hard_to_wear', 'tangled_wig', 'uncomfortable_shoes', 'late', 'hard_to_contact'
  ]::text[]
);


-- 2) submit_rental_review ---------------------------------------------
drop function if exists public.submit_rental_review(uuid, int, text[], text[], text, text[], boolean);
create or replace function public.submit_rental_review(
  p_order_item_id uuid,
  p_rating int,
  p_liked_tags text[] default '{}',
  p_disliked_tags text[] default '{}',
  p_comment text default null,
  p_image_urls text[] default '{}',
  p_anonymous boolean default false
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_liked    text[] := coalesce(p_liked_tags, '{}');
  v_disliked text[] := coalesce(p_disliked_tags, '{}');
  v_liked_keys text[] := array[
    'clean', 'like_new', 'matches_photo', 'like_character', 'photogenic',
    'comfortable', 'size_accurate', 'nice_wig', 'on_time', 'well_packed'
  ];
  v_disliked_keys text[] := array[
    'stain_smell', 'damaged', 'incomplete', 'not_as_photo', 'tight', 'loose',
    'hot', 'hard_to_wear', 'tangled_wig', 'uncomfortable_shoes', 'late', 'hard_to_contact'
  ];
  v_tight    boolean;
  v_loose    boolean;
  v_accurate boolean;
  v_size_fit text;
  v_id       uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;

  -- คำ: รวมสองฝั่งอย่างน้อย 1 · ฝั่งละไม่เกิน 5 · ไม่ซ้ำ · ไม่มี null · เป็น key ที่รู้จักของฝั่งนั้น
  if cardinality(v_liked) + cardinality(v_disliked) = 0
     or cardinality(v_liked) > 5
     or cardinality(v_disliked) > 5
     or array_position(v_liked, null) is not null
     or array_position(v_disliked, null) is not null
     or cardinality(v_liked) <> (select count(distinct t) from unnest(v_liked) t)
     or cardinality(v_disliked) <> (select count(distinct t) from unnest(v_disliked) t)
     or not (v_liked <@ v_liked_keys)
     or not (v_disliked <@ v_disliked_keys) then
    raise exception 'INVALID_REVIEW';
  end if;

  v_tight    := 'tight' = any (v_disliked);
  v_loose    := 'loose' = any (v_disliked);
  v_accurate := 'size_accurate' = any (v_liked);
  v_size_fit := case
    when v_tight and not v_loose and not v_accurate then 'small'
    when v_loose and not v_tight and not v_accurate then 'large'
    when v_accurate and not v_tight and not v_loose then 'fit'
    else null
  end;

  -- ตรวจสิทธิ์ สถานะออเดอร์ คะแนน ข้อความ รูป และกันรีวิวซ้ำ ด้วยฟังก์ชันเดิม
  v_id := public.submit_review(
    p_order_item_id,
    p_rating,
    v_size_fit,
    p_comment,
    p_image_urls,
    null::integer,
    coalesce(p_anonymous, false)
  );

  update public.product_reviews
     set liked_tags = v_liked, disliked_tags = v_disliked
   where id = v_id;

  return v_id;
end $function$;

revoke all on function public.submit_rental_review(uuid, int, text[], text[], text, text[], boolean) from public, anon;
grant execute on function public.submit_rental_review(uuid, int, text[], text[], text, text[], boolean) to authenticated;


-- ตรวจผล --------------------------------------------------------------
-- ต้องได้ 2 แถว (liked_tags, disliked_tags) · text[] · not null · default '{}'
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'product_reviews'
  and column_name in ('liked_tags', 'disliked_tags');

-- ต้องได้ 1 แถว และ security_definer = true
select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef as security_definer
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'submit_rental_review';
