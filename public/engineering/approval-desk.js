(()=>{
const launch=document.createElement('button')
launch.id='approvalDesk';launch.className='btn';launch.textContent='متابعة الاعتمادات'
;($('.workspace-quick-phases')||$('#projectsTab')).after(launch)
const dlg=document.createElement('dialog')
dlg.id='approvalReview';dlg.setAttribute('aria-labelledby','arTitle')
document.body.append(dlg)
const modes=['كل الإجراءات','متأخر','خلال ٧ أيام','بانتظار الرد','ملاحظات الجهات','تعطيل','بلا موعد','تصاريح']
let mode=0,items=[]
const delta=d=>Math.round((Date.parse(d)-Date.parse(today()))/86400000)
function collect(){
 const list=[]
 for(const p of visible()){
  if(stopped(p))continue
  const add=(key,kind,title,owner,due,note,cycle)=>{
   if(!managerPreview()&&owner!==previewUser)return
   if(onlyMine&&previewUser&&owner!==previewUser)return
   if($('#engineer').value&&owner!==$('#engineer').value)return
   list.push({p,key,kind,title,owner,due,note,cycle})
  }
  const pick=$('#stagefilter').value
  if(p.permit!=='صدرت'&&(!pick||pick==='permit')){
   const req=missing(p)
   add('permit','permit',req.length?'نواقص التصريح · '+req.length:'مكتمل المتطلبات',p.owner,'',req.join('، ')||'راجع إصدار التصريح')
  }
  for(const key of activeKeys(p)){
   const s=p.stages[key],data=workflowStage(p,key),b=data.blocker,c=latestSubmission(data.submissions)
   if(pick&&pick!==key||pick&&$('#statefilter').value&&s.status!==$('#statefilter').value)continue
   if(s.status==='N/A'&&s.exemptedBy)continue
   const blocked=b?.reason&&b.reason!=='لا يوجد تعطيل'
   if(blocked)add(key,'block',b.reason,b.actionOwner,b.due,[b.waitingOn,b.nextAction].filter(Boolean).join(' · '))
   if(c&&c.outcome!=='اعتماد'){
    add(key,'cycle',c.outcome,c.responseOwner||s.engineer,c.resubmitBy||s.date,[c.reference,c.submitted,c.comments].filter(Boolean).join(' · '),c)
   }else if(!blocked&&(s.status==='N/A'||!['OK','DONE','HOLD'].includes(s.status))){
    add(key,'stage',s.status==='N/A'?'استثناء غير معتمد':statusCodeText(s.status),s.engineer,s.date,s.note||data.review?.status||'لم تُسجّل ملاحظة')
   }
  }
 }
 return list.sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'))
}
function draw(){
 const q=$('#arSearch').value.trim().toLowerCase(),who=$('#arWho').value,k=$('#arStage').value
 const pool=items.filter(r=>(!who||who===r.owner)&&(!k||r.key===k)&&[r.p.id,r.p.name,r.p.sketch,r.note,r.title,r.owner].join(' ').toLowerCase().includes(q))
 const sets=modes.map((_,i)=>pool.filter(r=>i===7?r.kind==='permit':r.kind!=='permit'&&[true,delta(r.due)<0,delta(r.due)>=0&&delta(r.due)<7,r.title==='بانتظار الرد',r.title==='ملاحظات',r.kind==='block',!r.due][i]))
 $('#arTabs').innerHTML=modes.map((t,i)=>'<button aria-pressed="'+(mode===i)+'" data-bucket="'+i+'">'+t+' <b>'+sets[i].length+'</b></button>').join('')
 $('#arResults').innerHTML=sets[mode].map(r=>{
 const n=delta(r.due),key=r.key==='permit'?'Permit':columnTitle(r.key)
 const action=r.kind==='permit'?'<button class="btn xs" data-workflow-hub="'+esc(r.p.id)+'">ملف الاعتمادات</button>':r.kind==='stage'&&workflowEditable(r.p,r.key)?'<button class="btn xs" data-stage-index="'+items.indexOf(r)+'">تعديل المرحلة</button>':workflowButton(r.p,r.key,workflowEditable(r.p,r.key)?r.kind==='cycle'?'submission':'blocker':'view','فتح السجل',r.cycle?.id)
 return '<article><div><strong>'+esc(r.p.id)+'</strong> '+esc(r.p.name)+'</div><div><b>'+esc(key)+'</b><br>'+esc(r.title)+'</div><div>'+esc(r.note)+'</div><div>'+esc(r.owner||'غير مسند')+'</div><div class="'+(n<0?'arLate':'')+'"><bdi>'+esc(r.due||(mode===7?'—':'بلا موعد'))+'</bdi>'+(n<0?'<br>تأخير '+(-n)+' يوم':n===0?' · اليوم':'')+'</div>'+action+'</article>'
 }).join('')||'<p>لا توجد نتائج ضمن الاختيارات الحالية.</p>'
}
launch.onclick=()=>{
 if(window.NITAQ_REQUIRE_SHARED && (!sharedWorkspaceActor || !sharedWorkspacePermissions || !sharedWorkspace))return toast('انتظر اكتمال تحميل الجلسة');
 items=collect();mode=$('#stagefilter').value==='permit'?7:0
 const options=(key,label)=>[...new Set(items.map(x=>x[key]).filter(Boolean))].map(v=>'<option value="'+esc(v)+'">'+esc(label(v))+'</option>').join('')
 dlg.innerHTML='<div class="arHead"><h2 id="arTitle">متابعة الاعتمادات</h2><button class="btn" id="arClose">إغلاق</button></div><p>حسب فلاتر الجدول، باستثناء المتوقف والمغلق. الأعداد للإجراءات، والتصاريح للمشاريع.</p><div class="arTools"><input id="arSearch" aria-label="بحث داخل الاعتمادات" placeholder="المشروع، المالك، رقم المعاملة أو الملاحظة"><select aria-label="مسؤول الإجراء" id="arWho"><option value="">كل المسؤولين</option>'+options('owner',v=>v)+'</select><select id="arStage" aria-label="الجهة"><option value="">كل الجهات</option>'+options('key',v=>v==='permit'?'التصريح':columnTitle(v))+'</select></div><div id="arTabs"></div><div id="arResults" aria-live="polite"></div>'
 $('#arClose').onclick=()=>dlg.close()
 $('#arSearch').oninput=$('#arWho').onchange=$('#arStage').onchange=draw
 draw();dlg.showModal()
}
dlg.onclick=e=>{
 const b=e.target.closest('button');if(!b||b.id==='arClose')return
 const activeProjects=new Set(projects)
 if(items.some(r=>!activeProjects.has(r.p))){e.stopPropagation();dlg.close();toast('تحدّثت المشاريع، افتح المتابعة من جديد');return}
 if(b.dataset.bucket){mode=Number(b.dataset.bucket);if($('#arStage').value==='permit'&&mode!==7||mode===7)$('#arStage').value='';draw();$('#arTabs').children[mode].focus();$('#arResults').scrollTop=0}
 if(b.dataset.workflowHub||b.dataset.workflowProject)dlg.close()
 if(b.dataset.stageIndex){const r=items[b.dataset.stageIndex];dlg.close();const current=projects.find(p=>p.id===r.p.id);if(current===r.p&&workflowEditable(current,r.key))editStage(current,r.key);else toast('تغيّرت بيانات المشروع، افتح المتابعة من جديد')}
}
})()
