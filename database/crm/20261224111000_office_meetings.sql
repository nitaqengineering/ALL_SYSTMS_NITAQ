begin;
create table nitaq_crm_private.office_meetings (
 id uuid primary key,
 lead_id text not null,
 host_id text not null,
 booked_by text not null,
 day date not null,
 start_at time not null,
 end_at time not null check (end_at > start_at),
 room text not null check (room in ('office','remote')),
 status text not null check (status in ('pending','confirmed','completed','cancelled')),
 purpose text not null check (length(btrim(purpose)) between 1 and 240),
 minutes text not null check (length(minutes)<=3000),
 next_step text not null check (length(next_step)<=500),
 rev integer not null default 1,
 updated_at timestamptz not null default now(),
 check (status<>'completed' or length(btrim(minutes))>0)
);
create index office_meetings_day on nitaq_crm_private.office_meetings(day,start_at);
alter table nitaq_crm_private.office_meetings enable row level security;
revoke all on nitaq_crm_private.office_meetings from public,anon,authenticated;

create function public.nitaq_crm_office_meetings_v1(
 p_from date default null, p_to date default null, p_item jsonb default null
) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
 actor public.nitaq_crm_profiles;
 previous nitaq_crm_private.office_meetings;
 draft nitaq_crm_private.office_meetings;
 global_view boolean;
 boss boolean;
 office_today date := (now() at time zone 'Asia/Dubai')::date;
begin
 select * into actor from public.nitaq_crm_profiles where auth_user_id=auth.uid() and active;
 if not found then raise insufficient_privilege;end if;
 boss:=actor.role='owner';
 global_view:=boss or actor.perms->'seeAll' is not distinct from 'true'::jsonb;

 if p_item is null then
   p_from:=coalesce(p_from,office_today);
   p_to:=coalesce(p_to,p_from);
   if p_to<p_from or p_to-p_from>31 then raise invalid_parameter_value;end if;
   return (
     select coalesce(jsonb_agg((to_jsonb(m)-'booked_by'-'lead_id'-'purpose'-'minutes'-'next_step')||
       jsonb_build_object('editable',rights.can_edit)||
       case when rights.can_read then jsonb_build_object('lead_id',m.lead_id,'purpose',m.purpose,
         'minutes',m.minutes,'next_step',m.next_step)
       else '{}'::jsonb end order by m.day,m.start_at,m.id),'[]'::jsonb)
     from nitaq_crm_private.office_meetings m
     left join public.nitaq_crm_records l on l.id=m.lead_id and l.entity='lead'
     cross join lateral (select
       boss or actor.id in (m.host_id,m.booked_by) as can_edit,
       global_view or actor.id in (m.host_id,m.booked_by) or
         coalesce(actor.id in(l.data->>'ownerId',l.data->>'engineerId'),false) as can_read) rights
     where m.day between p_from and p_to);
 end if;

 -- A booking and its overlap check are serialized across both host and room.
 perform pg_advisory_xact_lock(69713666221311911);
 draft.id:=(p_item->>'id')::uuid;
 select * into previous from nitaq_crm_private.office_meetings where id=draft.id for update;
 if found and not (boss or actor.id in (previous.host_id,previous.booked_by)) then raise insufficient_privilege;end if;
 if previous.rev is distinct from (p_item->>'rev')::int then
   raise exception 'office_meeting_stale' using errcode='40001';
 end if;

 draft.lead_id:=coalesce(previous.lead_id,p_item->>'lead_id');
 draft.host_id:=p_item->>'host_id';
 draft.booked_by:=coalesce(previous.booked_by,actor.id);
 draft.day:=(p_item->>'day')::date;
 draft.start_at:=(p_item->>'start_at')::time;
 draft.end_at:=(p_item->>'end_at')::time;
 draft.room:=p_item->>'room';
 draft.status:=p_item->>'status';
 draft.purpose:=trim(p_item->>'purpose');
 draft.minutes:=trim(coalesce(p_item->>'minutes',''));
 draft.next_step:=trim(coalesce(p_item->>'next_step',''));
 if draft.id is null or (draft.end_at is not null and draft.end_at<=draft.start_at) or
    (draft.status='completed' and draft.minutes='') then raise invalid_parameter_value;end if;
 if previous.id is null and not exists(select 1 from public.nitaq_crm_records l
   where l.entity='lead' and l.id=draft.lead_id and (global_view or actor.id in(l.data->>'ownerId',l.data->>'engineerId')))
 then raise insufficient_privilege;end if;
 if draft.host_id is distinct from previous.host_id and not exists (
   select 1 from public.nitaq_crm_profiles p where p.id=draft.host_id and p.active
 ) then raise invalid_parameter_value;end if;
 if draft.status<>'cancelled' and exists(
   select 1 from nitaq_crm_private.office_meetings m
   where m.id<>draft.id and m.day=draft.day and m.status<>'cancelled'
     and m.start_at<draft.end_at and m.end_at>draft.start_at
     and (m.host_id=draft.host_id or (m.room='office' and draft.room='office'))
 ) then raise exception 'office_meeting_overlap' using errcode='23P01';end if;
 insert into nitaq_crm_private.office_meetings(id,lead_id,host_id,booked_by,day,start_at,end_at,room,status,purpose,minutes,next_step)
 values(draft.id,draft.lead_id,draft.host_id,draft.booked_by,draft.day,draft.start_at,draft.end_at,draft.room,draft.status,draft.purpose,draft.minutes,draft.next_step)
 on conflict (id) do update
 set host_id=excluded.host_id,day=excluded.day,start_at=excluded.start_at,end_at=excluded.end_at,room=excluded.room,
 status=excluded.status,purpose=excluded.purpose,minutes=excluded.minutes,next_step=excluded.next_step,
 rev=office_meetings.rev+1,updated_at=now()
 returning * into draft;
 return (to_jsonb(draft)-'booked_by')||jsonb_build_object('editable',true);
end $fn$;
revoke all on function public.nitaq_crm_office_meetings_v1(date,date,jsonb) from public,anon;
grant execute on function public.nitaq_crm_office_meetings_v1(date,date,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
