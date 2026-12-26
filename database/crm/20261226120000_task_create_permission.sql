begin;
do $migration$
declare
 source text := pg_get_functiondef('public.nitaq_crm_apply_v2(uuid,jsonb,boolean)'::regprocedure);
 guard text := $old$elsif ent='task' then allowed=old_doc is not null and old_doc->>'engineerId'=actor.id and next_doc is not null and (next_doc-'workst'-'doneAt')=(old_doc-'workst'-'doneAt');$old$;
begin
 if strpos(source,guard)=0 then raise exception 'Unexpected CRM task guard'; end if;
 execute replace(source,guard,$new$elsif ent='task' then
     allowed=(old_doc is not null and old_doc->>'engineerId'=actor.id and next_doc is not null and (next_doc-'workst'-'doneAt')=(old_doc-'workst'-'doneAt'))
       or (old_doc is null and next_doc is not null and actor.perms->'taskCreate'='true'::jsonb
           and next_doc->>'createdBy'=actor.id
           and (next_doc->>'engineerId'=actor.id or actor.perms->'assign'='true'::jsonb)
           and nullif(btrim(next_doc->>'title'),'') is not null
           and coalesce(next_doc->>'workst','')='' and coalesce(next_doc->>'doneAt','')=''
           and exists(select 1 from public.nitaq_crm_profiles p where p.id=next_doc->>'engineerId' and p.active));$new$);
end $migration$;
do $grant$
begin
 update public.nitaq_crm_profiles p set perms=coalesce(p.perms,'{}'::jsonb)||'{"taskCreate":true}'::jsonb
 from auth.users u where p.auth_user_id=u.id and p.active and p.role='engineer'
  and lower(split_part(u.email,'@',1))='mariam.msf21';
 if not found then raise exception 'Active Mariam CRM profile not found'; end if;
end $grant$;
commit;
