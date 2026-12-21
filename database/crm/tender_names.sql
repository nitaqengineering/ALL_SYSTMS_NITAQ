create function public.nitaq_crm_tender_names_v1()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'company',c.company) order by c.name,c.company,c.id),'[]'::jsonb)
 from nitaq_crm_private.contractors c
 where exists(select 1 from public.nitaq_crm_profiles a
   where a.auth_user_id=auth.uid() and a.active
   and (a.role='owner' or a.perms->'clients'='true'::jsonb or a.perms->'partnerEdit'='true'::jsonb or a.perms->'partnerView'='true'::jsonb)
   and (a.role='owner' or a.perms->'seeAll'='true'::jsonb or c.creator=a.id));
$$;
revoke all on function public.nitaq_crm_tender_names_v1() from public,anon;
grant execute on function public.nitaq_crm_tender_names_v1() to authenticated;
notify pgrst,'reload schema';