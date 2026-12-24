const meetingStatuses={pending:'مبدئي',confirmed:'مؤكد',completed:'تم الاجتماع',cancelled:'ملغي'};
const meetingRooms={office:'غرفة الاجتماعات',remote:'اتصال / أونلاين'};
function OfficeMeetings({db,me,sb}){
 const [day,setDay]=useState(todayISO),[week,setWeek]=useState(false),[rows,setRows]=useState([]);
 const [draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [feedback,setFeedback]=useState(''),[error,setError]=useState('');
 const [refresh,setRefresh]=useState(0);
 const dialog=useRef(null),lock=useRef(false);
 const endDay=week?addDays(day,6):day;
 const clients=cIdx(db);
 const leads=new Map(db.leads.map(l=>[l.id,l]));
 const name=l=>[clients.get(l?.clientId)?.name,l?.projectNo?'مشروع '+l.projectNo:l?.sketchNo?'اسكتش '+l.sketchNo:''].filter(Boolean).join(' · ');
 useEffect(()=>{
   let keep=true;
   setLoading(true);setRows([]);setError('');
   if(!sb){setLoading(false);return;}
   sb.rpc('nitaq_crm_office_meetings_v1',{p_from:day,p_to:endDay,p_item:null}).then(result=>{
     if(!keep)return;
     if(result.error){setError('تعذّر تحميل اجتماعات المكتب. اضغط تحديث للمحاولة مرة أخرى.');return;}
     setRows(result.data||[]);
   }).catch(()=>{if(keep)setError('تعذّر الاتصال بجدول الاجتماعات.');}).finally(()=>{if(keep)setLoading(false)});
   return()=>{keep=false};
 },[sb,day,endDay,refresh]);
 useEffect(()=>{if(draft&&dialog.current&&!dialog.current.open)dialog.current.showModal()},[!!draft]);
 const change=(k,v)=>setDraft(d=>({...d,[k]:v}));
 const show=d=>{setError('');setFeedback('');setDraft(d)};
 const create=()=>show({id:crypto.randomUUID(),day,host_id:me.id,lead_id:'',start_at:'09:00',end_at:'09:45',room:'office',status:'confirmed',purpose:'',minutes:'',next_step:''});
 async function save(e){
   e.preventDefault();
   if(lock.current)return;
   if(!draft.purpose.trim()||draft.end_at<=draft.start_at)return setError('اكتب سبب الاجتماع واختر وقت نهاية بعد البداية.');
   if(draft.status==='completed'&&!draft.minutes.trim())return setError('اكتب محضر الاجتماع قبل تسجيله كمكتمل.');
   lock.current=true;setBusy(true);setError('');
   try{
     const r=await sb.rpc('nitaq_crm_office_meetings_v1',{p_from:null,p_to:null,p_item:draft});
     if(r.error)throw r.error;
     setDraft(null);setFeedback('تم حفظ الاجتماع.');setRefresh(x=>x+1);
   }catch(err){
     setError(err.code==='23P01'?'المسؤول أو غرفة الاجتماعات عندهم حجز متداخل. جرّب موعد أو مكان تاني.':
       err.code==='40001'?'الاجتماع اتعدّل من مستخدم تاني. حدّث الجدول قبل الحفظ.':
       err.code==='42501'?'حسابك لا يملك صلاحية إجراء التعديل.':'لم يتأكد الحفظ. راجع المدخلات والاتصال.');
   }finally{lock.current=false;setBusy(false);}
 }
 if(!sb)return <p role="status">سجّل الدخول لعرض جدول الاجتماعات المشترك.</p>;
 return <section className="card fieldItem partnerBook meetingDesk">
  <div className="dayTools"><h3>اجتماعات المكتب</h3>
   <button type="button" className="btn gold" onClick={create}>＋ حجز اجتماع</button>
   <button type="button" className="btn ghost" aria-pressed={!week} onClick={()=>setWeek(false)}>اليوم</button>
   <button type="button" className="btn ghost" aria-pressed={week} onClick={()=>setWeek(true)}>الأسبوع</button>
   <label>{week?'بداية الأسبوع المعروض':'التاريخ'} <input type="date" className="in" value={day} onChange={e=>setDay(e.target.value||todayISO())}/></label>
   <button type="button" className="btn ghost" onClick={()=>setDay(todayISO())}>ارجع لتاريخ اليوم</button>
   <button type="button" className="btn ghost" disabled={loading} onClick={()=>setRefresh(x=>x+1)}>تحديث</button>
  </div>
  <p className="hint">المواعيد بتوقيت الإمارات. الجدول يبدأ باجتماعات اليوم.</p>
  {feedback&&<p role="status">{feedback}</p>}
  {!draft&&error&&<p role="alert">{error}</p>}
  {!error&&<p role="status">{loading?'جارٍ تحميل المواعيد…':rows.length?rows.length+' اجتماع':'لا توجد اجتماعات مسجّلة في الفترة دي.'}</p>}
  <div className="partnerGrid"><table><thead><tr>{['التاريخ والوقت','المالك / السجل','المسؤول والمكان','موضوع الاجتماع','الحالة','المحضر'].map(x=><th key={x} scope="col">{x}</th>)}</tr></thead>
  <tbody>{rows.map(r=><tr key={r.id}>
   <td><bdi>{r.day} · {r.start_at.slice(0,5)} – {r.end_at.slice(0,5)}</bdi></td>
   <td>{name(leads.get(r.lead_id))||'موعد محجوز'}</td>
   <td>{uName(db,r.host_id)||'موظف'} · {meetingRooms[r.room]}</td>
   <td>{r.purpose||'—'}</td><td>{meetingStatuses[r.status]}</td>
   <td>{r.minutes&&<details><summary>عرض المحضر</summary><p>{r.minutes}</p>{r.next_step&&<p>الخطوة التالية · {r.next_step}</p>}</details>}
    {r.editable&&<button type="button" className="btn ghost sm" onClick={()=>show({...r,start_at:r.start_at.slice(0,5),end_at:r.end_at.slice(0,5)})}>{r.status==='completed'?'تعديل المحضر':'تعديل / تسجيل المحضر'}</button>}</td>
  </tr>)}</tbody></table></div>
  {draft&&<dialog ref={dialog} aria-labelledby="meetingTitle" onCancel={e=>{e.preventDefault();if(!busy)show(null)}}>
   <form onSubmit={save}>
    <h3 id="meetingTitle">{draft.rev?'تعديل الاجتماع':'حجز اجتماع'}</h3>
    {!draft.rev?<label>المالك / الاسكتش أو المشروع<select className="in" required value={draft.lead_id} onChange={e=>change('lead_id',e.target.value)}><option value="">اختر السجل</option>{db.leads.filter(l=>isMine(me,l)).map(l=><option key={l.id} value={l.id}>{name(l)}</option>)}</select></label>:<p>{name(leads.get(draft.lead_id))||'المالك مرتبط بالسجل'}</p>}
    <label>المسؤول<select className="in" required value={draft.host_id} onChange={e=>change('host_id',e.target.value)}>
     {!uOpts(db).some(u=>u.id===draft.host_id)&&<option value={draft.host_id}>{uName(db,draft.host_id)||'المسؤول الحالي'}</option>}
     {uOpts(db).map(u=><option key={u.id} value={u.id}>{u.l}</option>)}</select></label>
    <label>اليوم<input type="date" required className="in" value={draft.day} onChange={e=>change('day',e.target.value)}/></label>
    <label>من<input type="time" required className="in" value={draft.start_at} onChange={e=>change('start_at',e.target.value)}/></label>
    <label>إلى<input type="time" required className="in" value={draft.end_at} onChange={e=>change('end_at',e.target.value)}/></label>
    <label>المكان<select className="in" value={draft.room} onChange={e=>change('room',e.target.value)}>{Object.entries(meetingRooms).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label>الحالة<select className="in" value={draft.status} onChange={e=>change('status',e.target.value)}>{Object.entries(meetingStatuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label>سبب الاجتماع<input required maxLength={240} className="in" value={draft.purpose} onChange={e=>change('purpose',e.target.value)}/></label>
    {draft.rev&&<>
     <label>محضر الاجتماع<textarea required={draft.status==='completed'} maxLength={3000} className="in" value={draft.minutes} onChange={e=>change('minutes',e.target.value)}/></label>
     <label>الخطوة التالية<textarea maxLength={500} className="in" value={draft.next_step} onChange={e=>change('next_step',e.target.value)}/></label>
    </>}
    {error&&<p role="alert">{error}</p>}
    <footer><button type="submit" className="btn gold" disabled={busy}>{busy?'جارٍ الحفظ…':'حفظ الاجتماع'}</button><button type="button" className="btn ghost" disabled={busy} onClick={()=>show(null)}>إلغاء</button></footer>
   </form>
  </dialog>}
 </section>
}
