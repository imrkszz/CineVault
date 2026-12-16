-- ============================================================================
-- CineVault — Schema Supabase (Local-First + Sync Last-Write-Wins)
-- Execute este script no SQL Editor do seu projeto Supabase.
-- ============================================================================

create table if not exists public.media_items (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  external_id text not null,
  source text not null check (source in ('tmdb', 'anilist', 'jikan', 'manual')),
  category text not null check (category in ('anime', 'anime_movie', 'movie', 'series')),
  title text not null,
  original_title text,
  year integer,
  poster_url text,
  palette jsonb not null default '["99, 102, 241", "168, 85, 247"]'::jsonb,
  synopsis text not null default '',
  genres jsonb not null default '[]'::jsonb,
  status text not null check (status in ('want_to_watch', 'watched')),
  rating numeric(2,1) check (rating is null or (rating >= 0.5 and rating <= 5.0)),
  tags jsonb not null default '[]'::jsonb,
  review text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_media_items_user_updated
  on public.media_items (user_id, updated_at desc);

create index if not exists idx_media_items_user_category
  on public.media_items (user_id, category)
  where deleted_at is null;

-- Row Level Security (cada usuário enxerga e modifica apenas seus próprios títulos)
alter table public.media_items enable row level security;

drop policy if exists "Users can view their own media items" on public.media_items;
create policy "Users can view their own media items"
  on public.media_items
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own media items" on public.media_items;
create policy "Users can insert their own media items"
  on public.media_items
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own media items" on public.media_items;
create policy "Users can update their own media items"
  on public.media_items
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own media items" on public.media_items;
create policy "Users can delete their own media items"
  on public.media_items
  for delete
  using (auth.uid() = user_id);
