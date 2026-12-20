do $patch$
declare src text; prev text:=$prev$       if profile#>>'{permissions,editProject}' is distinct from 'true' or
         ((current_doc-'stages'-'workflow'-'history'-'permit'-'supervision'-'tender') - array['name','sketch','projectType','workKind','desc','descEn','location','owner','service','telecom','system','municipality','info','documents','requests']) is distinct from
         ((next_doc-'stages'-'workflow'-'history'-'permit'-'supervision'-'tender') - array['name','sketch','projectType','workKind','desc','descEn','location','owner','service','telecom','system','municipality','info','documents','requests']) or
         not nitaq_engineering.document_edits_allowed(current_doc,next_doc) then
         raise exception 'Project administration requires manager' using errcode='42501';
       end if;
$prev$; replacement text:=$new$       if (profile#>>'{permissions,editProject}' is distinct from 'true' and
           (profile#>'{permissions,editDocuments}' is distinct from 'true'::jsonb or
            (current_doc - array['stages','workflow','history','permit','supervision','tender','info','documents','requests']) is distinct from
            (next_doc - array['stages','workflow','history','permit','supervision','tender','info','documents','requests']))) or
         ((current_doc-'stages'-'workflow'-'history'-'permit'-'supervision'-'tender') - array['name','sketch','projectType','workKind','desc','descEn','location','owner','service','telecom','system','municipality','info','documents','requests']) is distinct from
         ((next_doc-'stages'-'workflow'-'history'-'permit'-'supervision'-'tender') - array['name','sketch','projectType','workKind','desc','descEn','location','owner','service','telecom','system','municipality','info','documents','requests']) or
         not nitaq_engineering.document_edits_allowed(current_doc,next_doc) then
         raise exception 'Project administration requires manager' using errcode='42501';
       end if;
$new$;
begin
 src:=pg_get_functiondef('public.nitaq_engineering_workspace_save_v1(uuid,jsonb,jsonb,jsonb)'::regprocedure);
 if position(prev in src)=0 or position($entry$profile#>>'{permissions,editProject}' is distinct from 'true') then$entry$ in src)=0 then raise exception 'Unexpected project guard'; end if;
 execute replace(replace(src,prev,replacement),$entry$profile#>>'{permissions,editProject}' is distinct from 'true') then$entry$,$target$profile#>>'{permissions,editProject}' is distinct from 'true' and
        profile#>'{permissions,editDocuments}' is distinct from 'true'::jsonb) then$target$);
end $patch$;
