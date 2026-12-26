-- Engineering/accounting database only. Shared storage for the contracts section of the portal.
-- Every ACTIVE workspace member may read and edit; only the creator or a manager may delete.
-- Tables are RLS-locked and reachable only through these SECURITY DEFINER RPCs. Saves are
-- compare-and-swap on revision, so one person's edit never silently overwrites another's.
-- It reads workspace membership and, for the Open Project sheet, a project's documents; it never
-- changes projects, stages or accounting records.
begin;

create table if not exists nitaq_engineering.contract_files(
 uid text primary key check (uid ~ '^[A-Za-z0-9_-]{3,64}$'),
 revision bigint not null default 1 check (revision>0),
 sketch_no text not null default '',
 project_no text not null default '',
 owner_name text not null default '',
 status text not null default '',
 payload jsonb not null,
 created_by uuid not null, created_name text not null, created_at timestamptz not null default clock_timestamp(),
 updated_by uuid not null, updated_name text not null, updated_at timestamptz not null default clock_timestamp(),
 deleted_by uuid, deleted_name text, deleted_at timestamptz
);
comment on table nitaq_engineering.contract_files is 'NITAQ_SHARED_CONTRACTS_V1';
-- Who changed what and when. `before` keeps the replaced version; quick consecutive autosaves by the
-- same person keep only the version from before their first one (see contract_log).
create table if not exists nitaq_engineering.contract_changes(
 id bigint generated always as identity primary key,
 uid text not null references nitaq_engineering.contract_files(uid),
 action text not null check (action in ('create','edit','delete','restore')),
 revision bigint not null, before jsonb,
 actor uuid not null, actor_name text not null,
 started_at timestamptz not null default clock_timestamp(), at timestamptz not null default clock_timestamp()
);
create index if not exists contract_changes_uid on nitaq_engineering.contract_changes(uid,id desc);
alter table nitaq_engineering.contract_files enable row level security;
alter table nitaq_engineering.contract_changes enable row level security;
revoke all on nitaq_engineering.contract_files,nitaq_engineering.contract_changes from public,anon,authenticated;

-- The active workspace member calling, or 42501.
create or replace function nitaq_engineering.contract_actor() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare profile jsonb; email text;
begin
 profile:=nitaq_engineering.workspace_profile();
 if profile is null or auth.uid() is null then raise exception 'Contracts access denied' using errcode='42501'; end if;
 select u.email into email from auth.users u where u.id=auth.uid();
 return jsonb_build_object('id',auth.uid(),'name',coalesce(nullif(btrim(profile->>'name'),''),email,'—'),
   'manager',coalesce((profile->>'manager')::boolean,false));
end $$;

-- savedAt and the open tab change on every autosave and are not edits.
create or replace function nitaq_engineering.contract_content(p jsonb) returns jsonb
language sql immutable set search_path='' as $$ select p-'savedAt'-'view' $$;

create or replace function nitaq_engineering.contract_log(p_file nitaq_engineering.contract_files,p_action text,p_me jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare last nitaq_engineering.contract_changes;
begin
 select * into last from nitaq_engineering.contract_changes where uid=p_file.uid order by id desc limit 1;
 if p_action='edit' and last.action='edit' and last.actor=(p_me->>'id')::uuid and last.started_at>clock_timestamp()-interval '15 minutes' then
   update nitaq_engineering.contract_changes set revision=p_file.revision+1,at=clock_timestamp() where id=last.id;
   return;
 end if;
 insert into nitaq_engineering.contract_changes(uid,action,revision,before,actor,actor_name)
 values(p_file.uid,p_action,case p_action when 'create' then p_file.revision else p_file.revision+1 end,
   case p_action when 'edit' then p_file.payload end,(p_me->>'id')::uuid,p_me->>'name');
end $$;

create or replace function nitaq_engineering.contract_summary(p nitaq_engineering.contract_files) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('uid',p.uid,'revision',p.revision,'sketch',p.sketch_no,'projNo',p.project_no,'owner',p.owner_name,
  'status',p.status,'created_by',p.created_by,'created_name',p.created_name,'updated_by',p.updated_by,'updated_name',p.updated_name,
  'updated',p.updated_at,'deleted',p.deleted_at,'deleted_name',p.deleted_name) $$;

revoke all on function nitaq_engineering.contract_actor(),nitaq_engineering.contract_content(jsonb),
 nitaq_engineering.contract_log(nitaq_engineering.contract_files,text,jsonb),nitaq_engineering.contract_summary(nitaq_engineering.contract_files) from public,anon,authenticated;

-- Everything but the contents. A manager also receives deleted files, to restore them.
create or replace function public.nitaq_contracts_list_v1() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me jsonb;
begin
 me:=nitaq_engineering.contract_actor();
 return jsonb_build_object('me',me,'files',coalesce((select jsonb_agg(nitaq_engineering.contract_summary(f) order by f.updated_at desc)
   from nitaq_engineering.contract_files f where f.deleted_at is null or (me->>'manager')::boolean),'[]'::jsonb));
end $$;

create or replace function public.nitaq_contracts_get_v1(p_uid text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare f nitaq_engineering.contract_files;
begin
 perform nitaq_engineering.contract_actor();
 select * into f from nitaq_engineering.contract_files where uid=p_uid;
 if not found then return jsonb_build_object('result','missing'); end if;
 if f.deleted_at is not null then return jsonb_build_object('result','deleted','file',nitaq_engineering.contract_summary(f)); end if;
 return jsonb_build_object('result','found','file',nitaq_engineering.contract_summary(f),'payload',f.payload);
end $$;

-- p_expected is the revision the editor started from; null creates. Sending the same contents again is
-- harmless, so a save whose answer was lost can simply be repeated.
create or replace function public.nitaq_contracts_save_v1(p_uid text,p_expected bigint,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me jsonb; f nitaq_engineering.contract_files; sketch text; project text; owner text; state text; outcome text:='saved'; twins jsonb;
begin
 me:=nitaq_engineering.contract_actor();
 if p_uid is null or p_uid !~ '^[A-Za-z0-9_-]{3,64}$' or p_payload is null or jsonb_typeof(p_payload)<>'object'
   or p_payload->>'_app' is distinct from 'nitaq-system' or jsonb_typeof(p_payload#>'{project,vals}') is distinct from 'object'
   or p_payload#>>'{project,vals,uid}' is distinct from p_uid then raise exception 'Invalid contract file' using errcode='22023'; end if;
 if length(p_payload::text)>3000000 then raise exception 'Contract file too large' using errcode='22023'; end if;
 sketch:=left(btrim(coalesce(p_payload#>>'{open,vals,sketchNo}','')),60);
 project:=left(btrim(coalesce(p_payload#>>'{project,vals,projNo}','')),60);
 owner:=left(btrim(coalesce(p_payload#>>'{project,vals,ownerName}','')),300);
 state:=left(btrim(coalesce(p_payload#>>'{open,vals,status}','')),40);
 perform pg_advisory_xact_lock(hashtextextended('nitaq-contract:'||p_uid,0));
 select * into f from nitaq_engineering.contract_files where uid=p_uid for update;
 if not found then
   -- Deletes only hide a file, so an absent one was lost with a database restore: take the editor's copy.
   insert into nitaq_engineering.contract_files(uid,sketch_no,project_no,owner_name,status,payload,created_by,created_name,updated_by,updated_name)
   values(p_uid,sketch,project,owner,state,p_payload,(me->>'id')::uuid,me->>'name',(me->>'id')::uuid,me->>'name') returning * into f;
   perform nitaq_engineering.contract_log(f,'create',me);
 elsif f.deleted_at is not null then outcome:='deleted';
 elsif nitaq_engineering.contract_content(f.payload)=nitaq_engineering.contract_content(p_payload) then outcome:='unchanged';
 elsif p_expected is distinct from f.revision then outcome:='conflict';
 else
   perform nitaq_engineering.contract_log(f,'edit',me);
   update nitaq_engineering.contract_files set revision=revision+1,sketch_no=sketch,project_no=project,owner_name=owner,status=state,payload=p_payload,
     updated_by=(me->>'id')::uuid,updated_name=me->>'name',updated_at=clock_timestamp() where uid=p_uid returning * into f;
 end if;
 -- Numbers typed by hand (or arriving from old devices) can still clash: report it, never block the save.
 select jsonb_agg(jsonb_build_object('uid',o.uid,'owner',o.owner_name,'sketch',o.sketch_no=f.sketch_no and f.sketch_no<>'',
   'project',upper(o.project_no)=upper(f.project_no) and f.project_no<>'')) into twins
  from nitaq_engineering.contract_files o where o.uid<>f.uid and o.deleted_at is null and f.deleted_at is null
   and ((f.sketch_no<>'' and o.sketch_no=f.sketch_no) or (f.project_no<>'' and upper(o.project_no)=upper(f.project_no)));
 return jsonb_build_object('result',outcome,'file',nitaq_engineering.contract_summary(f),'duplicates',coalesce(twins,'[]'::jsonb));
end $$;

-- Hide or bring back a file; its contents and history stay in the database.
create or replace function public.nitaq_contracts_delete_v1(p_uid text,p_expected bigint,p_restore boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me jsonb; f nitaq_engineering.contract_files;
begin
 me:=nitaq_engineering.contract_actor();
 select * into f from nitaq_engineering.contract_files where uid=p_uid for update;
 if not found then raise exception 'Unknown contract file' using errcode='22023'; end if;
 if not (me->>'manager')::boolean and (coalesce(p_restore,false) or f.created_by is distinct from (me->>'id')::uuid) then
   raise exception 'Only the creator or a manager may delete' using errcode='42501'; end if;
 if (f.deleted_at is null)=coalesce(p_restore,false) then return jsonb_build_object('result','unchanged','file',nitaq_engineering.contract_summary(f)); end if;
 if p_expected is distinct from f.revision then return jsonb_build_object('result','conflict','file',nitaq_engineering.contract_summary(f)); end if;
 perform nitaq_engineering.contract_log(f,case when coalesce(p_restore,false) then 'restore' else 'delete' end,me);
 update nitaq_engineering.contract_files set revision=revision+1,
   deleted_by=case when coalesce(p_restore,false) then null else (me->>'id')::uuid end,
   deleted_name=case when coalesce(p_restore,false) then null else me->>'name' end,
   deleted_at=case when coalesce(p_restore,false) then null else clock_timestamp() end where uid=p_uid returning * into f;
 return jsonb_build_object('result','saved','file',nitaq_engineering.contract_summary(f));
end $$;

-- The follow-up project(s) carrying this number, for the printed Open Project sheet. Read-only, and only
-- what every active member already reads in the follow-up workspace. "105" and "105-NT-2026" are one number.
create or replace function public.nitaq_contracts_project_v1(p_no text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare no text;
begin
 perform nitaq_engineering.contract_actor();
 no:=ltrim(regexp_replace(upper(btrim(coalesce(p_no,''))),'-NT-[0-9]{4}$',''),'0');
 if no='' then return '[]'::jsonb; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(p.data->>'name',''),
    'designer',coalesce((select s.data->>'engineer' from nitaq_engineering.stages s where s.project_id=p.id and s.stage_key='design'),''),
    'documents',coalesce((select jsonb_agg(jsonb_build_object('id',d->>'id','status',d->>'status','note',coalesce(d->>'note','')))
      from jsonb_array_elements(case when jsonb_typeof(p.data->'documents')='array' then p.data->'documents' else '[]'::jsonb end) d),'[]'::jsonb),
    'requests',coalesce((select jsonb_agg(jsonb_build_object('id',d->>'id','status',d->>'status','note',coalesce(d->>'note','')))
      from jsonb_array_elements(case when jsonb_typeof(p.data->'requests')='array' then p.data->'requests' else '[]'::jsonb end) d),'[]'::jsonb)) order by p.id)
   from nitaq_engineering.projects p where ltrim(regexp_replace(upper(btrim(p.id)),'-NT-[0-9]{4}$',''),'0')=no),'[]'::jsonb);
end $$;

revoke all on function public.nitaq_contracts_project_v1(text),public.nitaq_contracts_list_v1(),public.nitaq_contracts_get_v1(text),public.nitaq_contracts_save_v1(text,bigint,jsonb),
 public.nitaq_contracts_delete_v1(text,bigint,boolean) from public,anon;
grant execute on function public.nitaq_contracts_project_v1(text),public.nitaq_contracts_list_v1(),public.nitaq_contracts_get_v1(text),public.nitaq_contracts_save_v1(text,bigint,jsonb),
 public.nitaq_contracts_delete_v1(text,bigint,boolean) to authenticated;
insert into nitaq_engineering.migrations(version) values('20261227120000_shared_contracts') on conflict do nothing;
notify pgrst,'reload schema';
commit;
