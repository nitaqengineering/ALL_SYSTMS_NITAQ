begin;
create function nitaq_engineering.document_edits_allowed(a jsonb,b jsonb)
returns boolean language plpgsql immutable set search_path=pg_catalog as $doc$
declare k text; x jsonb; y jsonb; prior jsonb; item jsonb; allowed text[];
begin
 if a->'info' is distinct from b->'info' then
   x:=coalesce(a->'info','{}'); y:=b->'info';
   if jsonb_typeof(y) is distinct from 'object' then return false; end if;
   if exists(select from jsonb_object_keys(x) t(key) where not y ? key) then return false; end if;
   for k in select jsonb_object_keys(y) loop
     if x->k is not distinct from y->k then continue; end if;
     if jsonb_typeof(y->k)<>'string' or k not in ('email','phone','nameEn','idNumber','idExpiry','passportNumber','passportExpiry','titleDeedNumber','plotGovernment','plotPrivate','plotGovernmentExpiry','plotPrivateExpiry') and k !~ '^doc-[a-f0-9-]{36}$' then return false; end if;
     if k in ('plotGovernment','plotPrivate') and nullif(a->>'accountingProjectId','') is not null then return false; end if;
   end loop;
 end if;
 allowed:=array['id','name','status','expiry','note','builtin'];
 foreach k in array array['documents','requests'] loop
   if a->k is not distinct from b->k then continue; end if;
   x:=coalesce(a->k,'[]'); y:=b->k;
   if jsonb_typeof(y) is distinct from 'array' or jsonb_array_length(x)>jsonb_array_length(y) then return false; end if;
   if exists(select from jsonb_array_elements(x) o where not exists(select from jsonb_array_elements(y) n where n->'id'=o->'id'))
      or exists(select from jsonb_array_elements(y) n group by n->>'id' having count(*)>1) then return false; end if;
   for item in select * from jsonb_array_elements(y) loop
     if jsonb_typeof(item->'id') is distinct from 'string' or nullif(trim(item->>'id'),'') is null then return false; end if;
     select o into prior from jsonb_array_elements(x) o where o->'id'=item->'id';
     if prior=item then continue; end if;
     if (item-allowed) is distinct from (coalesce(prior,'{}')-allowed)
       or nullif(trim(item->>'name'),'') is null or jsonb_typeof(item->'name')<>'string'
       or coalesce(item->>'status','') <> all(case when k='documents' then array['ناقص','مستلم','منتهي الصلاحية','لا يلزم'] else array['مطلوب','تم التقديم','تم الاستلام','لا يلزم'] end)
       or (item ? 'note' and jsonb_typeof(item->'note')<>'string')
       or (item ? 'expiry' and jsonb_typeof(item->'expiry')<>'string')
       or (item ? 'builtin' and jsonb_typeof(item->'builtin')<>'boolean') then return false; end if;
   end loop;
 end loop;
 return true;
end $doc$;
revoke all on function nitaq_engineering.document_edits_allowed(jsonb,jsonb) from public,anon,authenticated;
do $test$
declare d jsonb:='{"documents":[{"id":"identity","name":"ID","status":"ناقص"}]}';
begin
 if not nitaq_engineering.document_edits_allowed(d,jsonb_set(d,'{documents,0,status}','"مستلم"'))
 or not nitaq_engineering.document_edits_allowed('{}','{"info":{"email":"a@example.org","idNumber":"123"},"requests":[{"id":"soil","name":"soil","status":"مطلوب"}]}')
 or nitaq_engineering.document_edits_allowed(d,'{"documents":[]}')
 or nitaq_engineering.document_edits_allowed(d,'{}')
 or nitaq_engineering.document_edits_allowed('{"accountingProjectId":"x"}','{"info":{"plotGovernment":"x"}}')
 or nitaq_engineering.document_edits_allowed('{}','{"info":{"admin":"1"}}')
 then raise exception 'Document guard test failed';end if;
end $test$;
do $patch$
declare src text; prev text:=$prev$       if profile#>>'{permissions,editProject}' is distinct from 'true' or
         ((current_doc-'stages'-'workflow'-'history'-'permit'-'supervision'-'tender') - array['name','sketch','projectType','workKind','desc','descEn','location','owner','service','telecom','system','municipality']) is distinct from
         ((next_doc-'stages'-'workflow'-'history'-'permit'-'supervision'-'tender') - array['name','sketch','projectType','workKind','desc','descEn','location','owner','service','telecom','system','municipality']) then
         raise exception 'Project administration requires manager' using errcode='42501';
       end if;
$prev$; replacement text:=$new$       if profile#>>'{permissions,editProject}' is distinct from 'true' or
         ((current_doc-'stages'-'workflow'-'history'-'permit'-'supervision'-'tender') - array['name','sketch','projectType','workKind','desc','descEn','location','owner','service','telecom','system','municipality','info','documents','requests']) is distinct from
         ((next_doc-'stages'-'workflow'-'history'-'permit'-'supervision'-'tender') - array['name','sketch','projectType','workKind','desc','descEn','location','owner','service','telecom','system','municipality','info','documents','requests']) or
         not nitaq_engineering.document_edits_allowed(current_doc,next_doc) then
         raise exception 'Project administration requires manager' using errcode='42501';
       end if;
$new$;
begin
 src:=pg_get_functiondef('public.nitaq_engineering_workspace_save_v1(uuid,jsonb,jsonb,jsonb)'::regprocedure);
 if position(prev in src)=0 or position(replacement in src)>0 then raise exception 'Unexpected project guard'; end if;
 execute replace(src,prev,replacement);
end $patch$;
commit;
