-- Preserve the referral kind and the contractor ID used by the tender directory.
begin;
alter table nitaq_crm_private.contractors
 add column contractor_type text check (contractor_type in ('main','sub')),
 add column specialty text not null default '',
 add constraint contractor_specialty_matches_type check (
   length(specialty)<=140 and
   case when contractor_type='sub' then length(btrim(specialty))>0 else specialty='' end
 );
create or replace function public.nitaq_crm_contractors_v1(p_item jsonb default null)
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
 if p_item ? 'contractor_type' then
   r.contractor_type:=nullif(trim(p_item->>'contractor_type'),'');
   r.specialty:=coalesce(trim(p_item->>'specialty'),'');
   if r.contractor_type is not null and r.contractor_type not in ('main','sub') then
     raise exception 'invalid_contractor_type' using errcode='22023';
   end if;
   if r.contractor_type='sub' and r.specialty='' then
     raise exception 'specialty_required' using errcode='22023';
   end if;
   if r.contractor_type is distinct from 'sub' then r.specialty:='';end if;
 else
   r.specialty:='';
 end if;
 if length(r.specialty)>140 then raise exception 'specialty_too_long' using errcode='22023';end if;
 if p_item->>'id' is null then
   insert into nitaq_crm_private.contractors(creator,kind,name,phone,company,area,email,notes,contractor_type,specialty)
   values(actor.id,r.kind,r.name,r.phone,r.company,r.area,r.email,r.notes,r.contractor_type,r.specialty) returning * into r;
 else
   select * into oldrow from nitaq_crm_private.contractors where id=(p_item->>'id')::uuid for update;
   if not found or (oldrow.creator<>actor.id and not (full_view and full_edit)) then raise insufficient_privilege;end if;
   if oldrow.rev is distinct from (p_item->>'rev')::bigint then raise exception 'stale_partner' using errcode='40001';end if;
   update nitaq_crm_private.contractors p set kind=r.kind,name=r.name,phone=r.phone,company=r.company,area=r.area,email=r.email,notes=r.notes,
    contractor_type=case when p_item ? 'contractor_type' then r.contractor_type else oldrow.contractor_type end,
    specialty=case when p_item ? 'contractor_type' then r.specialty else oldrow.specialty end,rev=p.rev+1,updated_at=now()
   where p.id=oldrow.id returning * into r;
 end if;
 return (to_jsonb(r)-'creator')||jsonb_build_object('editable',true);
end $fn$;
revoke all on function public.nitaq_crm_contractors_v1(jsonb) from public,anon;
grant execute on function public.nitaq_crm_contractors_v1(jsonb) to authenticated;

-- Use a distinct endpoint so the new frontend never saves classification to the old schema.
create function public.nitaq_crm_contractors_v2(p_item jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
begin
 if p_item is not null and p_item->>'id' is null and coalesce(p_item->>'contractor_type','') not in ('main','sub') then
   raise exception 'contractor_type_required' using errcode='22023';
 end if;
 return public.nitaq_crm_contractors_v1(p_item);
end $fn$;
revoke all on function public.nitaq_crm_contractors_v2(jsonb) from public,anon;
grant execute on function public.nitaq_crm_contractors_v2(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
