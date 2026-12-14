-- ============================================================================
-- Skema Database, RLS, RPC, Realtime & Storage untuk Aplikasi Pasangan "Berdua"
-- Jalankan seluruh isi file ini sekali di Supabase Dashboard -> SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Helper generator kode undangan unik (tanpa huruf/angka membingungkan 0/O/1/I)
create or replace function public.generate_invite_code(len integer default 6)
returns text
language plpgsql
as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i integer;
begin
  for i in 1..len loop
    result := result || substr(chars, floor(random() * length(chars) + 1)::integer, 1);
  end loop;
  return result;
end;
$$;

-- 2. Tabel Couples
create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  member_ids uuid[] not null,
  anniversary_date text,
  created_at bigint not null,
  updated_at bigint not null
);

-- 3. Tabel Profiles (terhubung ke auth.users)
create table if not exists public.profiles (
  uid uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null,
  invite_code text unique not null,
  couple_id uuid references public.couples(id) on delete set null,
  partner_id uuid references auth.users(id) on delete set null,
  location_sharing_enabled boolean not null default true,
  expo_push_token text,
  avatar_url text,
  created_at bigint not null,
  updated_at bigint not null
);

alter table public.profiles add column if not exists avatar_url text;

-- 4. Tabel Locations (lokasi & baterai real-time)
create table if not exists public.locations (
  couple_id uuid not null references public.couples(id) on delete cascade,
  uid uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null default 0,
  longitude double precision not null default 0,
  accuracy double precision,
  speed double precision,
  heading double precision,
  battery_level integer,
  is_charging boolean not null default false,
  is_sharing boolean not null default true,
  updated_at bigint not null,
  primary key (couple_id, uid)
);

-- 4b. Tabel Location History (riwayat perjalanan > 100m, otomatis terhapus setelah 7 hari)
create table if not exists public.location_history (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  uid uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  accuracy double precision,
  speed_kmh double precision not null default 0,
  distance_meters double precision not null default 0,
  recorded_at bigint not null
);

create index if not exists idx_location_history_couple_uid_time
  on public.location_history (couple_id, uid, recorded_at desc);

-- 5. Tabel Messages (chat privat teks, foto, & voice note + reply + reaksi)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  type text not null default 'text' check (type in ('text', 'image', 'audio')),
  text text not null default '',
  image_url text,
  audio_url text,
  audio_duration_ms integer,
  reply_to_id uuid,
  reply_to_text text,
  reply_to_sender text,
  reactions jsonb not null default '{}'::jsonb,
  read_by uuid[] not null default '{}',
  created_at bigint not null
);

alter table public.messages add column if not exists audio_url text;
alter table public.messages add column if not exists audio_duration_ms integer;
alter table public.messages add column if not exists reply_to_id uuid;
alter table public.messages add column if not exists reply_to_text text;
alter table public.messages add column if not exists reply_to_sender text;
alter table public.messages add column if not exists reactions jsonb not null default '{}'::jsonb;

do $$
declare
  cname text;
begin
  select conname into cname
  from pg_constraint
  where conrelid = 'public.messages'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%type%';
  if cname is not null then
    execute format('alter table public.messages drop constraint %I', cname);
  end if;
  alter table public.messages
    add constraint messages_type_check check (type in ('text', 'image', 'audio'));
exception
  when duplicate_object then null;
end $$;

create index if not exists idx_messages_couple_created
  on public.messages (couple_id, created_at desc);

-- 6. Tabel Moods (mood check-in harian)
create table if not exists public.moods (
  couple_id uuid not null references public.couples(id) on delete cascade,
  uid uuid not null references auth.users(id) on delete cascade,
  emoji text not null,
  label text not null,
  note text not null default '',
  updated_at bigint not null,
  primary key (couple_id, uid)
);

-- 4b. Tabel Location History (riwayat perjalanan > 100m, otomatis terhapus setelah 7 hari)
create table if not exists public.location_history (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  uid uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  accuracy double precision,
  speed_kmh double precision not null default 0,
  distance_meters double precision not null default 0,
  recorded_at bigint not null
);

create index if not exists idx_location_history_couple_uid_time
  on public.location_history (couple_id, uid, recorded_at desc);

-- 7. Tabel Daily Answers (pertanyaan harian pasangan)
create table if not exists public.daily_answers (
  couple_id uuid not null references public.couples(id) on delete cascade,
  date_key text not null,
  uid uuid not null references auth.users(id) on delete cascade,
  question_id text not null,
  question_text text not null,
  answer_text text not null,
  answered_at bigint not null,
  primary key (couple_id, date_key, uid)
);

-- 8. Tabel Notes (catatan bareng)
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  title text not null,
  content text not null default '',
  color text not null default '#FFF0F3',
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  created_at bigint not null,
  updated_at bigint not null
);

-- 9. Tabel Bucket Items (bucket list pasangan)
create table if not exists public.bucket_items (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  title text not null,
  category text not null default 'Liburan',
  completed boolean not null default false,
  completed_at bigint,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at bigint not null
);

-- 10. Tabel Events (kalender & tanggal penting)
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  title text not null,
  date text not null,
  recurring_yearly boolean not null default true,
  notes text not null default '',
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at bigint not null
);

-- 11. Tabel Saved Places (lokasi penting & notifikasi tiba/berangkat)
create table if not exists public.saved_places (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  name text not null,
  emoji text not null default '🏠',
  latitude double precision not null,
  longitude double precision not null,
  radius_meters integer not null default 150,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at bigint not null
);

create index if not exists idx_saved_places_couple_id
  on public.saved_places(couple_id, created_at desc);

-- 12. Tabel Memories (Album Kenangan Berdua)
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  title text not null,
  caption text not null default '',
  memory_date text not null,
  image_url text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  created_at bigint not null
);

create index if not exists idx_memories_couple_date
  on public.memories(couple_id, memory_date desc, created_at desc);

-- ============================================================================
-- Trigger otomatis membuat profil saat user baru mendaftar
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_code text;
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  clean_name text;
begin
  clean_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
    split_part(coalesce(new.email, 'Pengguna'), '@', 1)
  );

  loop
    new_code := public.generate_invite_code(6);
    exit when not exists (select 1 from public.profiles where invite_code = new_code);
  end loop;

  insert into public.profiles (
    uid,
    email,
    display_name,
    invite_code,
    couple_id,
    partner_id,
    location_sharing_enabled,
    expo_push_token,
    created_at,
    updated_at
  ) values (
    new.id,
    coalesce(new.email, ''),
    clean_name,
    new_code,
    null,
    null,
    true,
    null,
    now_ms,
    now_ms
  )
  on conflict (uid) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- Helper Security Definer & Row Level Security (RLS)
-- ============================================================================
create or replace function public.is_couple_member(target_couple_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.couples c
    where c.id = target_couple_id
      and auth.uid() = any(c.member_ids)
  );
$$;

alter table public.couples enable row level security;
alter table public.profiles enable row level security;
alter table public.locations enable row level security;
alter table public.messages enable row level security;
alter table public.moods enable row level security;
alter table public.daily_answers enable row level security;
alter table public.notes enable row level security;
alter table public.bucket_items enable row level security;
alter table public.events enable row level security;
alter table public.location_history enable row level security;
alter table public.saved_places enable row level security;
alter table public.memories enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.couples,
  public.profiles,
  public.locations,
  public.messages,
  public.moods,
  public.daily_answers,
  public.notes,
  public.bucket_items,
  public.events,
  public.location_history,
  public.saved_places,
  public.memories
to authenticated;

-- Policies: profiles
drop policy if exists "profiles_select_self_or_partner" on public.profiles;
create policy "profiles_select_self_or_partner"
  on public.profiles for select
  to authenticated
  using (
    auth.uid() = uid
    or (couple_id is not null and public.is_couple_member(couple_id))
  );

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = uid);

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
  on public.profiles for update
  to authenticated
  using (auth.uid() = uid)
  with check (auth.uid() = uid);

-- Policies: couples
drop policy if exists "couples_member_all" on public.couples;
create policy "couples_member_all"
  on public.couples for all
  to authenticated
  using (auth.uid() = any(member_ids))
  with check (auth.uid() = any(member_ids));

-- Policies: tabel data pasangan
drop policy if exists "locations_couple_member" on public.locations;
create policy "locations_couple_member"
  on public.locations for all
  to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

drop policy if exists "messages_couple_member" on public.messages;
create policy "messages_couple_member"
  on public.messages for all
  to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

drop policy if exists "moods_couple_member" on public.moods;
create policy "moods_couple_member"
  on public.moods for all
  to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

drop policy if exists "daily_answers_couple_member" on public.daily_answers;
create policy "daily_answers_couple_member"
  on public.daily_answers for all
  to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

drop policy if exists "notes_couple_member" on public.notes;
create policy "notes_couple_member"
  on public.notes for all
  to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

drop policy if exists "bucket_items_couple_member" on public.bucket_items;
create policy "bucket_items_couple_member"
  on public.bucket_items for all
  to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

drop policy if exists "events_couple_member" on public.events;
create policy "events_couple_member"
  on public.events for all
  to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

drop policy if exists "location_history_couple_member" on public.location_history;
create policy "location_history_couple_member"
  on public.location_history for all
  to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

drop policy if exists "saved_places_couple_member" on public.saved_places;
create policy "saved_places_couple_member"
  on public.saved_places for all
  to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

drop policy if exists "memories_couple_member" on public.memories;
create policy "memories_couple_member"
  on public.memories for all
  to authenticated
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

-- Otomatis hapus riwayat perjalanan yang lebih lama dari 7 hari (604.800.000 ms)
create or replace function public.cleanup_old_location_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cutoff_ms bigint := ((extract(epoch from now()) * 1000)::bigint - 604800000);
begin
  delete from public.location_history
  where couple_id = new.couple_id
    and recorded_at < cutoff_ms;
  return new;
end;
$$;

drop trigger if exists trg_cleanup_old_location_history on public.location_history;
create trigger trg_cleanup_old_location_history
  after insert on public.location_history
  for each row execute function public.cleanup_old_location_history();

-- ============================================================================
-- RPC Atomik: Pairing, Unpairing, Mark Messages Read
-- ============================================================================
create or replace function public.pair_with_invite_code(raw_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_uid uuid := auth.uid();
  normalized text := upper(trim(coalesce(raw_code, '')));
  my_profile public.profiles%rowtype;
  partner_profile public.profiles%rowtype;
  new_couple_id uuid;
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  if caller_uid is null then
    raise exception 'Kamu harus masuk terlebih dahulu.';
  end if;

  if length(normalized) < 4 then
    raise exception 'Masukkan kode undangan yang valid.';
  end if;

  select * into my_profile from public.profiles where uid = caller_uid for update;
  if not found then
    raise exception 'Profil akunmu tidak ditemukan.';
  end if;

  if my_profile.couple_id is not null then
    raise exception 'Akunmu sudah terhubung dengan pasangan.';
  end if;

  select * into partner_profile from public.profiles where invite_code = normalized for update;
  if not found then
    raise exception 'Kode undangan tidak ditemukan. Periksa kembali kodenya.';
  end if;

  if partner_profile.uid = caller_uid then
    raise exception 'Kamu tidak bisa memasukkan kode undanganmu sendiri.';
  end if;

  if partner_profile.couple_id is not null then
    raise exception 'Akun pasangan sudah terhubung dengan pengguna lain.';
  end if;

  insert into public.couples (member_ids, anniversary_date, created_at, updated_at)
  values (array[caller_uid, partner_profile.uid], null, now_ms, now_ms)
  returning id into new_couple_id;

  update public.profiles
  set couple_id = new_couple_id,
      partner_id = partner_profile.uid,
      updated_at = now_ms
  where uid = caller_uid;

  update public.profiles
  set couple_id = new_couple_id,
      partner_id = caller_uid,
      updated_at = now_ms
  where uid = partner_profile.uid;

  return new_couple_id;
end;
$$;

create or replace function public.unpair_couple(target_couple_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_uid uuid := auth.uid();
  couple_row public.couples%rowtype;
  member_uid uuid;
  new_code text;
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  if caller_uid is null then
    raise exception 'Kamu harus masuk terlebih dahulu.';
  end if;

  select * into couple_row from public.couples where id = target_couple_id for update;
  if not found or not (caller_uid = any(couple_row.member_ids)) then
    raise exception 'Data pasangan tidak ditemukan atau tidak memiliki akses.';
  end if;

  foreach member_uid in array couple_row.member_ids loop
    loop
      new_code := public.generate_invite_code(6);
      exit when not exists (select 1 from public.profiles where invite_code = new_code);
    end loop;

    update public.profiles
    set couple_id = null,
        partner_id = null,
        invite_code = new_code,
        updated_at = now_ms
    where uid = member_uid;
  end loop;

  delete from public.couples where id = target_couple_id;
end;
$$;

create or replace function public.mark_messages_read(target_couple_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_uid uuid := auth.uid();
begin
  if caller_uid is null or not public.is_couple_member(target_couple_id) then
    return;
  end if;

  update public.messages
  set read_by = array_append(read_by, caller_uid)
  where couple_id = target_couple_id
    and sender_id <> caller_uid
    and not (caller_uid = any(read_by));
end;
$$;

grant execute on function public.pair_with_invite_code(text) to authenticated;
grant execute on function public.unpair_couple(uuid) to authenticated;
grant execute on function public.mark_messages_read(uuid) to authenticated;

-- ============================================================================
-- Realtime Publication & Replica Identity
-- ============================================================================
alter table public.profiles replica identity full;
alter table public.couples replica identity full;
alter table public.locations replica identity full;
alter table public.notes replica identity full;
alter table public.bucket_items replica identity full;
alter table public.events replica identity full;
alter table public.saved_places replica identity full;
alter table public.memories replica identity full;

do $$
declare
  tbl text;
  tables text[] := array[
    'couples',
    'profiles',
    'locations',
    'messages',
    'moods',
    'daily_answers',
    'notes',
    'bucket_items',
    'events',
    'location_history',
    'saved_places',
    'memories'
  ];
begin
  foreach tbl in array tables loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception
      when duplicate_object then null;
    end;
  end loop;
end $$;

-- ============================================================================
-- Storage Bucket & Policy untuk Foto & Voice Note Chat (Fallback jika R2 belum aktif)
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-photos',
  'chat-photos',
  true,
  15728640,
  array['image/jpeg', 'image/png', 'image/webp', 'audio/mp4', 'audio/mpeg', 'audio/m4a', 'audio/aac', 'audio/x-m4a']
)
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "chat_photos_public_read" on storage.objects;
create policy "chat_photos_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'chat-photos');

drop policy if exists "chat_photos_couple_insert" on storage.objects;
create policy "chat_photos_couple_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chat-photos'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and public.is_couple_member(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "chat_photos_couple_delete" on storage.objects;
create policy "chat_photos_couple_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'chat-photos'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and public.is_couple_member(((storage.foldername(name))[1])::uuid)
  );

-- ============================================================================
-- Storage Bucket & Policy untuk Avatar Profil
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'avatars');

drop policy if exists "avatars_owner_insert" on storage.objects;
create policy "avatars_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_owner_delete" on storage.objects;
create policy "avatars_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
