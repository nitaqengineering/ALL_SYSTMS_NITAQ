create table nitaq_crm_private.partner_archive (
 id uuid primary key, removed_at timestamptz not null default now(), removed_by text not null, snapshot jsonb not null
);
alter table nitaq_crm_private.partner_archive enable row level security;
revoke all on nitaq_crm_private.partner_archive from public,anon,authenticated;
create function public.nitaq_crm_archive_partner_v1(p_id uuid,p_rev bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare a public.nitaq_crm_profiles; p nitaq_crm_private.partners;
begin
 select * into strict a from public.nitaq_crm_profiles where active and auth_user_id=auth.uid() for share;
 if a.role is distinct from 'owner' and (a.perms->'partnerDelete' is distinct from 'true'::jsonb or
 (a.perms->'partnerEdit' is distinct from 'true'::jsonb and a.perms->'clients' is distinct from 'true'::jsonb)) then raise insufficient_privilege; end if;
 select * into p from nitaq_crm_private.partners where id=p_id for update;
 if not found or (a.role is distinct from 'owner' and p.creator is distinct from a.id and
 (a.perms->'seeAll' is distinct from 'true'::jsonb or a.perms->'editAll' is distinct from 'true'::jsonb)) then raise insufficient_privilege; end if;
 if p.rev is distinct from p_rev then raise exception 'stale_partner' using errcode='40001'; end if;
 if exists(select 1 from public.nitaq_crm_records where entity in ('client','lead') and data->>'partnerId'=p_id::text)
 then raise exception 'linked_partner' using errcode='23503'; end if;
 insert into nitaq_crm_private.partner_archive(id,removed_by,snapshot) values(p.id,a.id,to_jsonb(p));
 delete from nitaq_crm_private.partners where id=p.id;
 return true;
end $$;
revoke all on function public.nitaq_crm_archive_partner_v1(uuid,bigint) from public,anon;
grant execute on function public.nitaq_crm_archive_partner_v1(uuid,bigint) to authenticated;
notify pgrst,'reload schema';
