-- NITAQ Showcase cloud: kept design versions and client notes pinned in the model.
-- Runs on the SEPARATE showcase Supabase project only.
--
-- versions — one row per upload. The files of the last 10 versions stay in storage, so an owner
--            link can switch between them at the same camera (before/after). Older files are
--            removed by the publish function; their rows stay as history.
-- notes    — a client's note on a spot in the model: text, where (point, level, room, camera)
--            and which version it was written on. The office answers with a reply and a status.
-- Nothing is readable with the public key: RLS on, no policies; only the edge functions
-- (service role) read and write.

begin;

create table if not exists public.showcase_versions (
  villa_slug  text not null references public.showcase_villas (slug) on delete cascade,
  version     integer not null check (version > 0),
  model_file  text not null check (model_file ~ '^[a-z0-9-]{1,80}\.bin$'),
  data_file   text not null check (data_file ~ '^[a-z0-9-]{1,80}\.json$'),
  note        text not null default '' check (length(note) <= 200),
  created_by  text not null default '',
  created_at  timestamptz not null default now(),
  files_kept  boolean not null default true,
  primary key (villa_slug, version)
);

create table if not exists public.showcase_notes (
  id          text primary key check (id ~ '^n[a-z0-9]{4,24}$'),
  villa_slug  text not null references public.showcase_villas (slug) on delete cascade,
  link_label  text not null default '',
  version     integer not null default 0,
  author      text not null default '' check (length(author) <= 80),
  body        text not null check (length(body) between 1 and 1000),
  at          jsonb not null,
  level       integer not null default 0,
  room        text not null default '' check (length(room) <= 120),
  view        text not null default '' check (length(view) <= 120),
  status      text not null default 'new' check (status in ('new', 'seen', 'done')),
  reply       text not null default '' check (length(reply) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists showcase_notes_villa on public.showcase_notes (villa_slug, created_at);

alter table public.showcase_versions enable row level security;
alter table public.showcase_notes    enable row level security;
revoke all on public.showcase_versions, public.showcase_notes from anon, authenticated;
grant select, insert, update, delete on public.showcase_versions, public.showcase_notes to service_role;

-- The current version of every villa already published becomes its first kept version.
insert into public.showcase_versions (villa_slug, version, model_file, data_file, created_by, created_at)
select slug, version, model_file, data_file, updated_by, updated_at from public.showcase_villas
on conflict do nothing;

commit;
