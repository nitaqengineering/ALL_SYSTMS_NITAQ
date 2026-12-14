-- CRM business conflicts are final HTTP 409 responses, not serialization retries.
-- PostgREST 14 retries SQLSTATE 40001 indefinitely. Preserve CAS and all permissions.
begin;
do $patch$
declare fn regprocedure := 'public.nitaq_crm_apply_v2(uuid,jsonb,boolean)'::regprocedure;
 definition text; patched text; occurrences integer;
begin
 select pg_get_functiondef(fn) into definition;
 occurrences := (length(definition)-length(replace(definition, 'errcode=''40001''', '')))/length('errcode=''40001''');
 if occurrences=0 and position('errcode=''PT409''' in definition)>0 then return; end if;
 if occurrences<>2 or position('CRM_CONFLICT profile' in definition)=0 or position('CRM_CONFLICT % %' in definition)=0 then
  raise exception 'Unexpected CRM save definition; no changes applied';
 end if;
 patched:=replace(definition, 'errcode=''40001''', 'errcode=''PT409''');
 execute patched;
end $patch$;
notify pgrst, 'reload schema';
commit;
