-- Backpressure: do not occupy API pool connections waiting for another CRM save.
-- Keep the same global transaction lock, CAS, receipt and authorization protocol.
begin;
do $patch$
declare fn regprocedure := 'public.nitaq_crm_apply_v2(uuid,jsonb,boolean)'::regprocedure;
 definition text; old_guard text := 'perform pg_advisory_xact_lock(734019921);';
 new_guard text := 'if not pg_try_advisory_xact_lock(734019921) then raise exception ''CRM_BUSY: retry this operation later'' using errcode=''PT503'';end if;';
begin
 select pg_get_functiondef(fn) into definition;
 if position(new_guard in definition)>0 then return;end if;
 if (length(definition)-length(replace(definition,old_guard,'')))/length(old_guard)<>1
    or position('errcode=''40001''' in definition)>0
    or position('errcode=''PT409''' in definition)=0 then
  raise exception 'Unexpected CRM save definition; apply conflict HTTP 409 fix first';
 end if;
 execute replace(definition,old_guard,new_guard);
end $patch$;
notify pgrst, 'reload schema';
commit;
