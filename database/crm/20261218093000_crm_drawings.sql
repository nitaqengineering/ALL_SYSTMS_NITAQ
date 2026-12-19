create table public.nitaq_crm_drawings (
 lead_id text not null references public.nitaq_crm_records(id) on delete restrict,
 revision_id text not null check (length(revision_id) between 1 and 80),
 kind text not null check (kind in ('2D','3D')),
 revision_number text not null default '',
 revision_reference text not null default '',
 file_type text not null check (file_type in ('image/png','image/jpeg','application/pdf')),
 payload text not null check (length(payload) between 12 and 2796204 and payload ~ '^[A-Za-z0-9+/]+={0,2}$'),
 created_by uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 primary key (lead_id,revision_id),
 check (octet_length(decode(payload,'base64')) <= 2097152 and
 case file_type when 'image/png' then substring(decode(payload,'base64'),1,8)=decode('89504e470d0a1a0a','hex')
 when 'image/jpeg' then substring(decode(payload,'base64'),1,3)=decode('ffd8ff','hex')
 else substring(decode(payload,'base64'),1,5)=decode('255044462d','hex') end)
);
alter table public.nitaq_crm_drawings enable row level security;
revoke all on public.nitaq_crm_drawings from public,anon,authenticated;
grant select on public.nitaq_crm_drawings to authenticated;
grant insert(lead_id,revision_id,kind,revision_number,revision_reference,file_type,payload) on public.nitaq_crm_drawings to authenticated;
create policy drawing_read on public.nitaq_crm_drawings for select to authenticated using (
 public.nitaq_is_active_user() and exists(select 1 from public.nitaq_crm_records r
 where r.entity='lead' and r.id=nitaq_crm_drawings.lead_id)
);
create policy drawing_upload on public.nitaq_crm_drawings for insert to authenticated with check (
 created_by=auth.uid() and public.nitaq_is_active_user() and exists(
 select 1 from public.nitaq_crm_records r join public.nitaq_crm_profiles p on p.auth_user_id=auth.uid() and p.active
 where r.entity='lead' and r.id=nitaq_crm_drawings.lead_id and coalesce(r.data->>'workst','')<>'Done'
 and (p.role='owner' or p.perms->'editAll'='true'::jsonb or p.id in (r.data->>'ownerId',r.data->>'engineerId'))
 and exists(select 1 from jsonb_array_elements(r.data->'crmActivities') a
 where a->>'id'=nitaq_crm_drawings.revision_id and a->>'kind'=nitaq_crm_drawings.kind
 and coalesce(a->>'number','')=nitaq_crm_drawings.revision_number and coalesce(a->>'reference','')=nitaq_crm_drawings.revision_reference))
);
notify pgrst,'reload schema';
