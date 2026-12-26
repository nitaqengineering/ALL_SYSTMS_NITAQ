begin;
do $migration$
declare
 source text := replace(pg_get_functiondef('public.nitaq_engineering_workspace_save_v1(uuid,jsonb,jsonb,jsonb)'::regprocedure),chr(13),'');
 guard text := $old$if task is distinct from old_task then
       if profile#>>'{permissions,edit}'$old$;
begin
 if strpos(source,guard)=0 then raise exception 'Unexpected engineering task guard'; end if;
 execute replace(source,guard,$new$if task is distinct from old_task then
       if old_task is null and profile#>'{permissions,taskCreate}'='true'::jsonb then
         if task->>'status' is distinct from 'open'
           or coalesce(btrim(task->>'title'),'')=''
           or not exists(select 1 from jsonb_array_elements(p_settings_before->'users') u
                where u->>'name'=task->>'engineer' and coalesce(u->>'active','true')='true')
           or not exists(select 1 from nitaq_engineering.stages s where s.project_id=task->>'projectId'
                and s.stage_key='design' and s.data->>'status' not in ('HOLD','DONE'))
           or (task->>'engineer' is distinct from profile->>'name'
              and profile#>'{permissions,assign}' is distinct from 'true'::jsonb) then
           raise exception 'Task creation or assignment denied' using errcode='42501';
         end if;
         continue;
       end if;
       if profile#>>'{permissions,edit}'$new$);
end $migration$;
do $grant$
declare updated smallint;
begin
 with candidate as (
  select (p.ordinality-1)::text idx
  from nitaq_engineering.workspace w
  cross join lateral jsonb_array_elements(w.settings->'users') with ordinality p
  join nitaq_engineering.auth_bindings_v2 b on b.profile_id=p.value->>'id'
  join auth.users u on u.id=b.user_id and lower(u.email)=lower(p.value->>'email')
  where w.id=true and coalesce(p.value->>'active','true')='true'
    and p.value->>'role'='مهندس' and lower(split_part(u.email,'@',1))='mariam.msf21'
 )
 update nitaq_engineering.workspace w
 set settings=jsonb_set(w.settings,array['users',c.idx,'permissions','taskCreate'],'true'::jsonb,true),
     revision=w.revision+1
 from candidate c where w.id=true and (select count(*) from candidate)=1;
 get diagnostics updated=row_count;
 if updated<>1 then raise exception 'Expected one active Mariam workspace profile'; end if;
end $grant$;
commit;
