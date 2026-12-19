create table public.nitaq_crm_cad (
 lead_id text not null,
 revision_id text not null,
 payload text not null check(length(payload) between 1368 and 6990508
  and payload ~ '^[A-Za-z0-9+/]+={0,2}$'
  and octet_length(decode(payload,'base64')) between 1024 and 5242880
  and encode(substring(decode(payload,'base64'),1,6),'escape') ~ '^AC10(12|14|15|18|21|24|27|32)$'),
 created_by uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 primary key(lead_id,revision_id),
 foreign key(lead_id,revision_id) references public.nitaq_crm_drawings(lead_id,revision_id) on delete restrict
);
alter table public.nitaq_crm_cad enable row level security;
revoke all on public.nitaq_crm_cad from public,anon,authenticated;
grant select on public.nitaq_crm_cad to authenticated;
grant insert(lead_id,revision_id,payload) on public.nitaq_crm_cad to authenticated;
create policy cad_access on public.nitaq_crm_cad for all to authenticated using (
 public.nitaq_is_active_user() and exists(
 select 1 from public.nitaq_crm_records r join public.nitaq_crm_profiles p on p.auth_user_id=auth.uid() and p.active
 where r.entity='lead' and r.id=nitaq_crm_cad.lead_id
 and (p.role='owner' or p.perms->'editAll'='true'::jsonb or p.id in (r.data->>'ownerId',r.data->>'engineerId')))
);
create policy cad_open on public.nitaq_crm_cad as restrictive for insert to authenticated with check (
 created_by=auth.uid() and exists(
 select 1 from public.nitaq_crm_drawings d join public.nitaq_crm_records r on r.id=d.lead_id and r.entity='lead'
 where d.lead_id=nitaq_crm_cad.lead_id and d.revision_id=nitaq_crm_cad.revision_id
 and coalesce(r.data->>'workst','')<>'Done')
);
notify pgrst,'reload schema';
