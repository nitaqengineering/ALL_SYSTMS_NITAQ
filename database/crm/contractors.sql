create table nitaq_crm_private.contractors(
 id uuid primary key default gen_random_uuid(), creator text not null, rev bigint not null default 1,
 kind text not null check(kind='مقاول'), name text not null check(length(name) between 1 and 140),
 company text not null check(length(company)<=140), phone text not null check(phone ~ '^[+]?[0-9]{7,15}$'),
 email text not null check(length(email)<=254), area text not null check(length(area)<=140),
 notes text not null check(length(notes)<=2000), updated_at timestamptz not null default now());
create unique index contractors_phone on nitaq_crm_private.contractors (ltrim(phone,'+'));
alter table nitaq_crm_private.contractors enable row level security;
revoke all on nitaq_crm_private.contractors from public,anon,authenticated;
create function public.nitaq_crm_contractors_v1(p_item jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare actor public.nitaq_crm_profiles; oldrow nitaq_crm_private.contractors; r nitaq_crm_private.contractors;
 boss boolean; full_edit boolean; full_view boolean;
begin
 select * into strict actor from public.nitaq_crm_profiles where auth_user_id=auth.uid() and active;
 boss:=actor.role is not distinct from 'owner';
 if not boss and actor.perms->'partnerEdit' is distinct from 'true'::jsonb and actor.perms->'clients' is distinct from 'true'::jsonb and
   (p_item is not null or actor.perms->'partnerView' is distinct from 'true'::jsonb) then raise insufficient_privilege;end if;
 full_edit:=boss or actor.perms->'editAll' is not distinct from 'true'::jsonb;
 full_view:=boss or actor.perms->'seeAll' is not distinct from 'true'::jsonb;
 if p_item is null then
   return (select coalesce(jsonb_agg((to_jsonb(p)-'creator')||jsonb_build_object('editable',(boss or actor.perms->'partnerEdit' is not distinct from 'true'::jsonb or actor.perms->'clients' is not distinct from 'true'::jsonb) and (full_edit or p.creator=actor.id)) order by p.updated_at desc),'[]'::jsonb)
     from nitaq_crm_private.contractors p where full_view or p.creator=actor.id);
 end if;
 r.kind:=p_item->>'kind';r.name:=trim(p_item->>'name');r.phone:=trim(p_item->>'phone');
 r.company:=trim(p_item->>'company');r.area:=trim(p_item->>'area');r.notes:=trim(p_item->>'notes');r.email:=trim(p_item->>'email');
 if r.phone ~ '^05[0-9]{8}$' then r.phone:='+971'||substr(r.phone,2);end if;
 if p_item->>'id' is null then
   insert into nitaq_crm_private.contractors(creator,kind,name,phone,company,area,email,notes)
   values(actor.id,r.kind,r.name,r.phone,r.company,r.area,r.email,r.notes) returning * into r;
 else
   select * into oldrow from nitaq_crm_private.contractors where id=(p_item->>'id')::uuid for update;
   if not found or (oldrow.creator<>actor.id and not (full_view and full_edit)) then raise insufficient_privilege;end if;
   if oldrow.rev is distinct from (p_item->>'rev')::bigint then raise exception 'stale_partner' using errcode='40001';end if;
   update nitaq_crm_private.contractors p set kind=r.kind,name=r.name,phone=r.phone,company=r.company,area=r.area,email=r.email,notes=r.notes,rev=p.rev+1,updated_at=now()
   where p.id=oldrow.id returning * into r;
 end if;
 return (to_jsonb(r)-'creator')||jsonb_build_object('editable',true);
end $fn$;
revoke all on function public.nitaq_crm_contractors_v1(jsonb) from public,anon;
grant execute on function public.nitaq_crm_contractors_v1(jsonb) to authenticated;
notify pgrst,'reload schema';